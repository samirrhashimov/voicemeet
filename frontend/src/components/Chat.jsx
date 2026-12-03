import { useState, useEffect, useRef } from "react";
import { FiCalendar, FiCheck, FiCopy, FiMic, FiSend } from "react-icons/fi";
import { toast } from "react-toastify";
import { Link } from "../router";
import ChatSidebar from "./ChatSidebar";
import {
  createChat,
  getMemoryStore,
  loadChatStore,
  saveChatStore,
  setMemoryStore,
} from "../services/chatHistory";

import {
  detectCorrections,
  detectExplicitSkips,
  detectSkippedField,
  formatAzDate,
  formatTimeRange,
  getMissingList,
  isBareSkip,
  isCancelIntent,
  isConfirmIntent,
  parseDurationAnswer,
  parseMeetingRequest,
  REQUIRED_FIELDS,
  updateMeetingDetails,
} from "../services/meetingParser";

import {
  buildCalendarEventBody,
  buildDemoEvent,
} from "../services/calendarEvent";

import {
  createMeetingRemote,
  getMeetingsRemote,
  isBackendUnreachable,
  parseMeetingRemote,
  updateMeetingRemote,
} from "../services/api";

import { auth } from "../firebase/config";
import { getMeetings, saveMeeting } from "../firebase/meetingService";

let messageSeq = 0;
const nextId = () => `msg-${Date.now()}-${messageSeq++}`;

// Aktiv söhbət olmayanda oxumaq üçün boş görünüş (yazıda avtomatik yaranır).
const EMPTY_CHAT_VIEW = {
  id: null,
  messages: [],
  meetingDetails: null,
  activeId: null,
  pendingField: null,
  skipped: [],
};

const LIST_HINTS = [
  "görüşlərim",
  "görüşləri",
  "görüş siyahısı",
  "siyahını göstər",
  "upcoming",
];

function isListIntent(text) {
  const normalized = String(text || "").toLowerCase();

  return LIST_HINTS.some((hint) => normalized.includes(hint));
}

function Chat({
  accessToken,
  sidebarOpen,
  onSidebarOpenChange,
  historyEnabled,
  onHistoryChange,
}) {
  const [store, setStore] = useState(() => {
    const memory = getMemoryStore();
    if (memory) return memory;
    if (historyEnabled) {
      const loaded = loadChatStore();
      if (loaded) return loaded;
    }
    const fresh = createChat();
    return { activeChatId: fresh.id, chats: [fresh] };
  });
  const [input, setInput] = useState("");
  const [isListening, setIsListening] = useState(false);
  const [isWorking, setIsWorking] = useState(false);

  const chat =
    store.chats.find((entry) => entry.id === store.activeChatId) ??
    EMPTY_CHAT_VIEW;
  const messages = chat.messages;
  const meetingDetails = chat.meetingDetails;
  const activeId = chat.activeId;
  const pendingField = chat.pendingField;
  const skipped = chat.skipped;

  const makeSetter = (key) => (updater) =>
    setStore((prev) => {
      // Aktiv söhbət yoxdursa ilk yazıda gizlicə yaranır.
      let { activeChatId, chats } = prev;
      if (!chats.some((entry) => entry.id === activeChatId)) {
        const fresh = createChat();
        activeChatId = fresh.id;
        chats = [fresh, ...chats];
      }
      return {
        activeChatId,
        chats: chats.map((entry) => {
          if (entry.id !== activeChatId) return entry;
          const value =
            typeof updater === "function" ? updater(entry[key]) : updater;
          return { ...entry, [key]: value, updatedAt: Date.now() };
        }),
      };
    });

  const setMessages = makeSetter("messages");
  const setMeetingDetails = makeSetter("meetingDetails");
  const setActiveId = makeSetter("activeId");
  const setPendingField = makeSetter("pendingField");
  const setSkipped = makeSetter("skipped");

  // Hər dəyişiklikdə yadda saxla (keçmiş bağlıdırsa yalnız sessiyaya).
  useEffect(() => {
    setMemoryStore(store);
    if (historyEnabled) saveChatStore(store);
  }, [store, historyEnabled]);

  const recognitionRef = useRef(null);
  const bottomRef = useRef(null);
  const inputRef = useRef(null);

  const startNewChat = () => {
    // Boş söhbət varsa yenisini açma, ona keç.
    const empty = store.chats.find((entry) => entry.messages.length === 0);
    if (empty) {
      switchChat(empty.id);
      return;
    }
    const fresh = createChat();
    setStore((prev) => ({
      activeChatId: fresh.id,
      chats: [fresh, ...prev.chats],
    }));
    setInput("");
  };

  const switchChat = (id) => {
    if (id === store.activeChatId) return;
    if (isListening && recognitionRef.current) {
      recognitionRef.current.stop();
      setIsListening(false);
    }
    setInput("");
    setStore((prev) => ({ ...prev, activeChatId: id }));
    if (typeof window !== "undefined" && window.innerWidth < 860) {
      onSidebarOpenChange(false);
    }
  };

  const deleteChat = (id) => {
    setStore((prev) => {
      const rest = prev.chats.filter((entry) => entry.id !== id);
      let activeChatId = prev.activeChatId;
      if (!rest.some((entry) => entry.id === activeChatId)) {
        activeChatId =
          rest.reduce(
            (best, entry) =>
              !best || entry.updatedAt > best.updatedAt ? entry : best,
            null
          )?.id ?? null;
      }
      return { activeChatId, chats: rest };
    });
    setInput("");
    toast.info("Söhbət silindi.");
  };

  const sidebar = (
    <ChatSidebar
      chats={store.chats}
      activeChatId={chat.id}
      disabled={isWorking}
      open={sidebarOpen}
      onSelect={switchChat}
      onNew={startNewChat}
      onDelete={deleteChat}
      onClose={() => onSidebarOpenChange(false)}
      historyEnabled={historyEnabled}
      onEnableHistory={() => onHistoryChange(true)}
    />
  );

  const pushMessage = (message) =>
    setMessages((prev) => [...prev, { id: nextId(), ...message }]);

  const updateMessage = (id, patch) =>
    setMessages((prev) =>
      prev.map((item) => (item.id === id ? { ...item, ...patch } : item))
    );

  const resetFlow = () => {
    setMeetingDetails(null);
    setActiveId(null);
    setPendingField(null);
    setSkipped([]);
  };

  // Platforma ilə fiziki ünvan bir-birini istisna edir — son deyilən qalır.
  const enforcePlaceExclusivity = (before, updated) => {
    if (updated.platform && updated.location) {
      if (updated.platform !== before.platform) {
        return { ...updated, location: null };
      }
      return { ...updated, platform: null };
    }
    return updated;
  };

  // İştirakçı dəyişəndə avtomatik başlıq da yenilənir (əl yazısı saxlanılır).
  const refreshTitle = (before, updated) => {
    if (updated.participant === before.participant) return updated;

    const oldAuto = before.participant
      ? `${before.participant} ilə görüş`
      : "Görüş";

    if (before.title && before.title !== oldAuto) return updated;

    return {
      ...updated,
      title: updated.participant ? `${updated.participant} ilə görüş` : "Görüş",
    };
  };

  // Speech Recognition — tanınan mətn birbaşa giriş qutusuna düşür
  useEffect(() => {
    const SpeechRecognition =
      window.SpeechRecognition || window.webkitSpeechRecognition;

    if (!SpeechRecognition) {
      return;
    }

    const recognition = new SpeechRecognition();

    recognition.lang = "az-AZ";
    recognition.continuous = true;
    recognition.interimResults = true;

    recognition.onresult = (event) => {
      let text = "";

      for (let i = 0; i < event.results.length; i++) {
        text += event.results[i][0].transcript + " ";
      }

      setInput(text.trim());
    };

    recognition.onend = () => {
      setIsListening(false);
    };

    recognition.onerror = (event) => {
      pushMessage({
        role: "assistant",
        kind: "error",
        text: "Səs tanıma xətası: " + event.error,
      });
      setIsListening(false);
    };

    recognitionRef.current = recognition;

    return () => {
      recognition.stop();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, isWorking]);

  // Yazı sahəsi mətnə görə böyüyür (maks. 120px, sonra scroll)
  useEffect(() => {
    const el = inputRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 120)}px`;
  }, [input]);

  const isEmpty = messages.length === 0;

  // İlk mesajdan sonra aşağı düşən chatbox-a fokusu qaytar
  useEffect(() => {
    if (!isEmpty) inputRef.current?.focus();
  }, [isEmpty]);

  // Mikrofonu idarə etmək
  const toggleListening = () => {
    if (!recognitionRef.current || isWorking) {
      if (!recognitionRef.current) {
        pushMessage({
          role: "assistant",
          kind: "error",
          text: "Brauzer səs tanıma funksiyasını dəstəkləmir. Əmri mətnlə yazın.",
        });
      }
      return;
    }

    if (isListening) {
      recognitionRef.current.stop();
      setIsListening(false);
    } else {
      setInput("");

      try {
        recognitionRef.current.start();
        setIsListening(true);
      } catch {
        pushMessage({
          role: "assistant",
          kind: "error",
          text: "Mikrofonu başlatmaq mümkün olmadı.",
        });
      }
    }
  };

  // Göndər: yeni əmr, dəqiqləşdirmə cavabı və ya siyahı istəyi
  const handleSend = async (rawText) => {
    const text = String(rawText ?? input).trim();

    if (!text || isWorking) return;

    if (isListening && recognitionRef.current) {
      recognitionRef.current.stop();
      setIsListening(false);
    }

    pushMessage({ role: "user", kind: "text", text });
    setInput("");

    const hasFlow = Boolean(meetingDetails);

    if (hasFlow && isCancelIntent(text)) {
      cancelMeeting();
    } else if (!hasFlow && isCancelIntent(text)) {
      pushMessage({
        role: "assistant",
        kind: "text",
        text: "Hazırda yaradılan görüş yoxdur.",
      });
    } else if (isListIntent(text)) {
      await showMeetings();
    } else if (hasFlow && pendingField) {
      await submitAnswer(text);
    } else if (hasFlow) {
      await submitCorrection(text);
    } else {
      await analyzeCommand(text);
    }
  };

  // Yeni əmri analiz etmək (əvvəlcə backend, əlçatmazdırsa lokal).
  // Kart göstərilmir — çatışmayanlar tək-tək soruşulur.
  const analyzeCommand = async (command) => {
    setIsWorking(true);

    try {
      let details;

      try {
        ({ details } = await parseMeetingRemote(command));
      } catch (err) {
        if (!isBackendUnreachable(err)) {
          pushMessage({ role: "assistant", kind: "error", text: err.message });
          return;
        }

        details = parseMeetingRequest(command);
      }

      if (activeId) {
        updateMessage(activeId, { status: "superseded" });
        setActiveId(null);
      }

      // Əmrin içində açıq keçilən sahələr ("email yoxdur").
      const initialSkipped = detectExplicitSkips(command).filter(
        (field) => !REQUIRED_FIELDS.includes(field)
      );

      setMeetingDetails(details);
      setSkipped(initialSkipped);

      const missing = getMissingList(details, initialSkipped);

      if (missing.length === 0) {
        pushMessage({
          role: "assistant",
          kind: "text",
          text: "Məlumatlar hazırdır — yoxlayıb təsdiqləyin 👇",
        });
        showConfirm(details);
        return;
      }

      setPendingField(missing[0].field);
      pushMessage({
        role: "assistant",
        kind: "text",
        text: missing[0].question,
        stoppable: true,
      });
    } catch {
      pushMessage({
        role: "assistant",
        kind: "error",
        text: "Görüş məlumatlarını analiz etmək mümkün olmadı.",
      });
    } finally {
      setIsWorking(false);
    }
  };

  // Dəqiqləşdirmə sualına cavab: dəyər çıxarılır, keçmək/düzəliş tutulur.
  const submitAnswer = async (text) => {
    if (isCancelIntent(text)) {
      cancelMeeting();
      return;
    }

    // Təsdiq sözləri suala cavab deyil ("ok" iştirakçı olmasın).
    if (isConfirmIntent(text)) {
      const retry = getMissingList(meetingDetails, skipped)[0];
      pushMessage({
        role: "assistant",
        kind: "text",
        text: retry ? `Başa düşmədim. ${retry.question}` : "Başa düşmədim.",
        stoppable: true,
      });
      return;
    }

    setIsWorking(true);

    try {
      // Düzəlişdirsə ("saat 5 olsun") köhnə dəyər əvvəl təmizlənir.
      const cleared = { ...meetingDetails };
      for (const field of detectCorrections(text, meetingDetails)) {
        cleared[field] = null;
      }

      let updated = cleared;
      const bare = isBareSkip(text);

      // "Neçə dəqiqə?" sualına "45" / "1 saat" kimi qısa cavab.
      const durationAnswer =
        !bare && pendingField === "duration" && !cleared.duration
          ? parseDurationAnswer(text)
          : null;

      if (durationAnswer) {
        updated = { ...cleared, duration: durationAnswer };
      } else if (!bare) {
        try {
          ({ details: updated } = await updateMeetingRemote(cleared, text));
        } catch (err) {
          if (!isBackendUnreachable(err)) {
            pushMessage({ role: "assistant", kind: "error", text: err.message });
            return;
          }

          updated = updateMeetingDetails(cleared, text);
        }
      }

      updated = enforcePlaceExclusivity(cleared, updated);
      updated = refreshTitle(meetingDetails, updated);

      const before = JSON.stringify(meetingDetails);
      const skipField = detectSkippedField(text, pendingField);
      const nextSkipped = [...skipped];
      const stillMissing = getMissingList(updated, nextSkipped).map(
        (item) => item.field
      );

      if (skipField && stillMissing.includes(skipField)) {
        if (REQUIRED_FIELDS.includes(skipField)) {
          setMeetingDetails(updated);
          const retry = getMissingList(updated, nextSkipped)[0];
          setPendingField(retry.field);
          pushMessage({
            role: "assistant",
            kind: "text",
            text: `Bu məlumat olmadan görüş yaratmaq olmur. ${retry.question}`,
            stoppable: true,
          });
          return;
        }

        nextSkipped.push(skipField);
      }

      const changed =
        JSON.stringify(updated) !== before ||
        nextSkipped.length !== skipped.length;

      setMeetingDetails(updated);
      setSkipped(nextSkipped);

      const missing = getMissingList(updated, nextSkipped);

      if (missing.length === 0) {
        pushMessage({
          role: "assistant",
          kind: "text",
          text: "Əla! Məlumatlar tamamdır — yoxlayıb təsdiqləyin 👇",
        });
        showConfirm(updated);
        return;
      }

      setPendingField(missing[0].field);
      pushMessage({
        role: "assistant",
        kind: "text",
        text: changed
          ? missing[0].question
          : `Başa düşmədim. ${missing[0].question}`,
        stoppable: true,
      });
    } catch {
      pushMessage({
        role: "assistant",
        kind: "error",
        text: "Əlavə məlumatı emal etmək mümkün olmadı.",
      });
    } finally {
      setIsWorking(false);
    }
  };

  // Təsdiq mərhələsində yazılan mətn: "bəli" təsdiqləyir,
  // başqa hər şey düzəliş sayılır və yeni təsdiq kartı çıxır.
  const submitCorrection = async (text) => {
    if (isConfirmIntent(text)) {
      await confirmMeeting(false);
      return;
    }

    setIsWorking(true);

    try {
      // "olsun" düzəliş bildirir, dəyərin özü deyil.
      const clean =
        text.replace(/\bolsun\b/gi, " ").replace(/\s+/g, " ").trim() || text;

      // Mətndə deyilən sahələri tapıb köhnə dəyərləri təmizləyirik.
      const stated = updateMeetingDetails(
        {
          title: null,
          date: null,
          time: null,
          duration: null,
          participant: null,
          email: null,
          platform: null,
          location: null,
        },
        clean
      );
      const cleared = { ...meetingDetails };
      for (const [key, value] of Object.entries(stated)) {
        if (value !== null && value !== undefined) cleared[key] = null;
      }

      let updated;

      try {
        ({ details: updated } = await updateMeetingRemote(cleared, clean));
      } catch (err) {
        if (!isBackendUnreachable(err)) {
          pushMessage({ role: "assistant", kind: "error", text: err.message });
          return;
        }

        updated = updateMeetingDetails(cleared, clean);
      }

      updated = enforcePlaceExclusivity(cleared, updated);
      updated = refreshTitle(meetingDetails, updated);

      setMeetingDetails(updated);

      const missing = getMissingList(updated, skipped);

      if (missing.length === 0) {
        showConfirm(updated);
        return;
      }

      setPendingField(missing[0].field);
      pushMessage({
        role: "assistant",
        kind: "text",
        text: missing[0].question,
        stoppable: true,
      });
    } catch {
      pushMessage({
        role: "assistant",
        kind: "error",
        text: "Düzəlişi emal etmək mümkün olmadı.",
      });
    } finally {
      setIsWorking(false);
    }
  };

  // Son təsdiq xülasəsi — köhnə təsdiq varsa köhnəlir.
  const showConfirm = (details) => {
    if (activeId) {
      updateMessage(activeId, { status: "superseded" });
    }

    const id = nextId();

    setMessages((prev) => [
      ...prev,
      { id, role: "assistant", kind: "confirm", details, status: "active" },
    ]);
    setActiveId(id);
    setPendingField(null);
  };

  // Görüşü ləğv etmək
  const cancelMeeting = () => {
    if (!meetingDetails) return;
    if (activeId) {
      updateMessage(activeId, { status: "cancelled" });
    }
    pushMessage({
      role: "assistant",
      kind: "text",
      text: "Görüş ləğv edildi.",
    });
    resetFlow();
  };

  // Yaradılmış görüşü chat-a əlavə etmək
  const finishCreation = (event, meta, demo, details) => {
    if (activeId) {
      updateMessage(activeId, { status: "done" });
    }

    pushMessage({
      role: "assistant",
      kind: "result",
      event,
      meta: { ...meta, demo },
      details,
    });
    if (!meta.stored && meta.storeWarning) {
      toast.error(meta.storeWarning);
    }
    resetFlow();
  };

  // Görüş yaratmaq (əvvəlcə backend, əlçatmazdırsa birbaşa rejim)
  const confirmMeeting = async (demo = false) => {
    if (isWorking || !meetingDetails || !activeId) return;

    if (getMissingList(meetingDetails, skipped).length > 0) {
      pushMessage({
        role: "assistant",
        kind: "error",
        text: "Görüşün bütün məlumatlarını tamamla.",
      });
      return;
    }

    if (!demo && !accessToken) {
      pushMessage({
        role: "assistant",
        kind: "error",
        text: "Təqvim qoşulmayıb — yuxarıdakı tənzimləmələrdən (çarx) Google Calendar-ı qoş.",
      });
      return;
    }

    const details = meetingDetails;

    setIsWorking(true);

    try {
      try {
        const idToken = await auth.currentUser?.getIdToken().catch(() => null);

        const data = await createMeetingRemote(details, accessToken, idToken, {
          demo,
        });

        finishCreation(
          data.event,
          {
            meetingId: data.meetingId,
            stored: data.stored,
            storeWarning: data.storeWarning,
          },
          demo,
          details
        );
        return;
      } catch (err) {
        if (!isBackendUnreachable(err)) {
          pushMessage({ role: "assistant", kind: "error", text: err.message });
          return;
        }
        // Backend əlçatmazdır — birbaşa rejimə keçirik.
      }

      if (demo) {
        const event = buildDemoEvent(details);

        let meetingId = null;
        let stored = false;
        let storeWarning = null;

        try {
          meetingId = await saveMeeting(details, event, { demo: true });
          stored = true;
        } catch (firestoreError) {
          storeWarning = firestoreError.message;
        }

        finishCreation(event, { meetingId, stored, storeWarning }, true, details);
        return;
      }

      const tokenResponse = await fetch(
        "https://www.googleapis.com/oauth2/v3/tokeninfo",
        {
          method: "POST",
          headers: {
            "Content-Type": "application/x-www-form-urlencoded",
          },
          body: new URLSearchParams({ access_token: accessToken }),
        }
      );

      const tokenInfo = await tokenResponse.json();

      if (!tokenResponse.ok) {
        throw new Error("Google giriş müddəti bitib. Yenidən hesabına qoşul.");
      }

      const requiredScope =
        "https://www.googleapis.com/auth/calendar.events";
      const grantedScopes = tokenInfo.scope?.split(" ") || [];

      if (!grantedScopes.includes(requiredScope)) {
        throw new Error(
          "Google Calendar üçün lazımi icazə yoxdur. Hesabdan çıxıb yenidən qoşul."
        );
      }

      const event = buildCalendarEventBody(details);

      const response = await fetch(
        "https://www.googleapis.com/calendar/v3/calendars/primary/events?conferenceDataVersion=1",
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${accessToken}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify(event),
        }
      );

      const data = await response.json();

      if (!response.ok) {
        throw new Error(
          data.error?.message ||
            "Google Calendar-da görüş yaratmaq mümkün olmadı."
        );
      }

      let meetingId = null;
      let stored = false;
      let storeWarning = null;

      try {
        meetingId = await saveMeeting(details, data);
        stored = true;
      } catch (firestoreError) {
        storeWarning = firestoreError.message;
      }

      finishCreation(data, { meetingId, stored, storeWarning }, false, details);
    } catch (err) {
      pushMessage({ role: "assistant", kind: "error", text: err.message });
    } finally {
      setIsWorking(false);
    }
  };

  // Görüş siyahısını chat-a gətirmək
  const showMeetings = async () => {
    setIsWorking(true);

    try {
      let data;

      try {
        const idToken = await auth.currentUser?.getIdToken();
        ({ meetings: data } = await getMeetingsRemote(idToken));
      } catch (backendError) {
        if (
          !isBackendUnreachable(backendError) &&
          backendError.status !== 503
        ) {
          throw backendError;
        }

        data = await getMeetings();
      }

      pushMessage({ role: "assistant", kind: "meetings", meetings: data });
    } catch (err) {
      pushMessage({
        role: "assistant",
        kind: "error",
        text: err.message || "Görüşləri yükləmək mümkün olmadı.",
      });
    } finally {
      setIsWorking(false);
    }
  };

  const answering = Boolean(meetingDetails && pendingField);

  const renderComposer = () => (
    <div className="composer">
      <button
        className={`mic-btn ${isListening ? "listening" : ""}`}
        onClick={toggleListening}
        disabled={isWorking}
        title="Səslə yaz"
      >
        <FiMic />
      </button>
      <textarea
        ref={inputRef}
        rows={1}
        value={input}
        onChange={(e) => setInput(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && !e.shiftKey) {
            e.preventDefault();
            handleSend();
          }
        }}
        placeholder={answering ? "Cavabınızı yazın..." : "Mesajınızı yazın..."}
        disabled={isWorking}
      />
      <button
        className="send-btn"
        onClick={() => handleSend()}
        disabled={isWorking || !input.trim()}
        title="Göndər"
      >
        <FiSend />
      </button>
    </div>
  );

  // Hələ mesaj yoxdursa: qarşılama + ekranın ortasında chatbox
  if (isEmpty) {
    return (
      <div className="chat-layout">
        {sidebar}
        <div className="chat-container">
          <div className="chat-empty">
            <div className="hero-top">
              <h1>Görüşlər indi çox asan.</h1>
              <p>Yaratmaq istədiyiniz görüşü deyin, qalanını mən həll edim.</p>
            </div>
            <div className="composer-wrap">{renderComposer()}</div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="chat-layout">
      {sidebar}
      <div className="chat-container">
        <div className="messages">
          {messages.map((message, index) => (
            <ChatMessage
              key={message.id}
              message={message}
              accessToken={accessToken}
              isWorking={isWorking}
              isLatest={index === messages.length - 1}
              onConfirm={confirmMeeting}
              onCancel={cancelMeeting}
            />
          ))}

          {isWorking && (
            <div className="msg assistant typing">
              <span></span>
              <span></span>
              <span></span>
            </div>
          )}

          <div ref={bottomRef}></div>
        </div>

        <div className="composer-wrap composer-drop">{renderComposer()}</div>
      </div>
    </div>
  );
}

async function copyToClipboard(text) {
  if (navigator.clipboard?.writeText) {
    await navigator.clipboard.writeText(text);
    return;
  }

  const area = document.createElement("textarea");
  area.value = text;
  area.style.position = "fixed";
  area.style.opacity = "0";
  document.body.appendChild(area);
  area.select();
  document.execCommand("copy");
  document.body.removeChild(area);
}

function messageToText(message) {
  if (message.text) return message.text;

  if (message.kind === "confirm" && message.details) {
    const d = message.details;
    return [
      "Görüş təsdiqi",
      `Başlıq: ${d.title || "Görüş"}`,
      `Tarix: ${d.date}, ${d.time} (${d.duration} dəq)`,
      `İştirakçı: ${d.participant || "—"}`,
      `E-poçt: ${d.email || "—"}`,
      `Məkan: ${d.location || d.platform || "—"}`,
    ].join("\n");
  }

  if (message.kind === "result" && message.event) {
    const d = message.details || {};
    const lines = [message.event.summary || "Görüş"];
    if (d.date) {
      lines.push(`Tarix: ${d.date}, ${d.time} (${d.duration} dəq)`);
    }
    if (d.participant) {
      lines.push(`İştirakçı: ${d.participant}${d.email ? ` (${d.email})` : ""}`);
    }
    if (d.location || d.platform) {
      lines.push(`Məkan: ${d.location || d.platform}`);
    }
    if (message.event.hangoutLink) {
      lines.push(`Qoşul: ${message.event.hangoutLink}`);
    }
    if (message.event.htmlLink) {
      lines.push(`Təqvim: ${message.event.htmlLink}`);
    }
    return lines.join("\n");
  }

  if (message.kind === "meetings" && message.meetings) {
    return message.meetings
      .map(
        (m) =>
          `• ${m.title || "Görüş"} — ${m.date}, ${m.time}${m.duration ? ` (${m.duration} dəq)` : ""}`
      )
      .join("\n");
  }

  return "";
}

function CopyButton({ text }) {
  const [copied, setCopied] = useState(false);
  const timer = useRef(null);

  useEffect(() => () => clearTimeout(timer.current), []);

  const handleCopy = async () => {
    try {
      await copyToClipboard(text);
    } catch {
      return;
    }
    setCopied(true);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setCopied(false), 1500);
  };

  return (
    <button
      type="button"
      className={`msg-copy${copied ? " copied" : ""}`}
      onClick={handleCopy}
      title={copied ? "Kopyalandı" : "Kopyala"}
    >
      {copied ? <FiCheck /> : <FiCopy />}
    </button>
  );
}

function ChatMessage({
  message,
  accessToken,
  isWorking,
  isLatest,
  onConfirm,
  onCancel,
}) {
  if (message.role === "user") {
    return (
      <div className="msg user">
        <div className="user-bubble">{message.text}</div>
        <div className="msg-actions user-actions">
          <CopyButton text={message.text} />
        </div>
      </div>
    );
  }

  if (message.kind === "error") {
    return <div className="msg error">{message.text}</div>;
  }

  if (message.kind === "text") {
    return (
      <div className="msg assistant">
        <p>{message.text}</p>
        <div className="msg-actions">
          {message.stoppable && isLatest && (
            <button
              type="button"
              className="stop-link"
              onClick={onCancel}
              disabled={isWorking}
            >
              Ləğv et
            </button>
          )}
          <CopyButton text={message.text} />
        </div>
      </div>
    );
  }

  if (message.kind === "confirm") {
    return (
      <div className="msg assistant">
        <ConfirmCard
          details={message.details}
          status={message.status}
          accessToken={accessToken}
          isWorking={isWorking}
          onConfirm={onConfirm}
          onCancel={onCancel}
        />
        <div className="msg-actions">
          <CopyButton text={messageToText(message)} />
        </div>
      </div>
    );
  }

  if (message.kind === "result") {
    return (
      <div className="msg assistant">
        <ResultCard
          event={message.event}
          meta={message.meta}
          details={message.details}
        />
        <div className="msg-actions">
          <CopyButton text={messageToText(message)} />
        </div>
      </div>
    );
  }

  if (message.kind === "meetings") {
    return (
      <div className="msg assistant">
        <MeetingsCard meetings={message.meetings} />
        {message.meetings?.length > 0 && (
          <div className="msg-actions">
            <CopyButton text={messageToText(message)} />
          </div>
        )}
      </div>
    );
  }

  return null;
}

function ConfirmCard({
  details,
  status,
  accessToken,
  isWorking,
  onConfirm,
  onCancel,
}) {
  const live = status === "active";

  return (
    <div className="msg assistant">
      <div className="card">
        <div className="card-head">
          <span className="card-icon">
            <FiCalendar />
          </span>
          <h3>Təsdiq</h3>
          {status === "done" && (
            <span className="status-pill created">YARADILDI</span>
          )}
          {status === "cancelled" && (
            <span className="status-pill demo">LƏĞV EDİLDİ</span>
          )}
        </div>

        <p className="confirm-title">{details.title || "Görüş"}</p>

        <table className="confirm-table">
          <tbody>
            <tr>
              <th scope="row">Tarix</th>
              <td>{formatAzDate(details.date)}</td>
            </tr>
            <tr>
              <th scope="row">Saat</th>
              <td>{formatTimeRange(details.time, details.duration)}</td>
            </tr>
            {details.participant && (
              <tr>
                <th scope="row">İştirakçı</th>
                <td>{details.participant}</td>
              </tr>
            )}
            {details.email && (
              <tr>
                <th scope="row">E-poçt</th>
                <td>{details.email}</td>
              </tr>
            )}
            {(details.location || details.platform) && (
              <tr>
                <th scope="row">Məkan</th>
                <td>{details.location || details.platform}</td>
              </tr>
            )}
          </tbody>
        </table>

        {live ? (
          <div className="confirm-foot">
            {!accessToken && (
              <p className="hint">
                Google bağlı deyil — yaratmaq üçün tənzimləmələrdən qoşulun.
              </p>
            )}
            <button
              className="btn btn-primary btn-block"
              onClick={() => onConfirm(false)}
              disabled={isWorking}
            >
              {isWorking && (
                <span className="btn-spinner" aria-hidden="true" />
              )}
              Təsdiqlə
            </button>
            <button className="btn-text" onClick={onCancel} disabled={isWorking}>
              Ləğv et
            </button>
          </div>
        ) : (
          <p className="hint">
            {status === "done"
              ? "Təsdiqləndi."
              : status === "superseded"
                ? "Köhnəlib."
                : "Ləğv edildi."}
          </p>
        )}
      </div>
    </div>
  );
}

function ResultCard({ event, meta, details }) {
  return (
    <div className="msg assistant">
      <div className="card">
        <div className="card-head">
          <span className="card-icon">
            <FiCheck />
          </span>
          <h3>
            {meta?.demo ? "Demo simulyasiya tamamlandı" : "Görüş yaradıldı"}
          </h3>
        </div>

        {meta?.demo && (
          <p className="demo-badge">DEMO SİMULYASİYA — real tədbir yaradılmadı</p>
        )}

        <p className="confirm-title">{event.summary}</p>

        <table className="confirm-table">
          <tbody>
            {details && (
              <>
                <tr>
                  <th scope="row">Tarix</th>
                  <td>{formatAzDate(details.date)}</td>
                </tr>
                <tr>
                  <th scope="row">Saat</th>
                  <td>{formatTimeRange(details.time, details.duration)}</td>
                </tr>
                {details.participant && (
                  <tr>
                    <th scope="row">İştirakçı</th>
                    <td>
                      {details.participant}
                      {details.email ? ` (${details.email})` : ""}
                    </td>
                  </tr>
                )}
                {!details.participant && details.email && (
                  <tr>
                    <th scope="row">E-poçt</th>
                    <td>{details.email}</td>
                  </tr>
                )}
                {(details.location || details.platform) && (
                  <tr>
                    <th scope="row">Məkan</th>
                    <td>{details.location || details.platform}</td>
                  </tr>
                )}
              </>
            )}
            {event.hangoutLink && (
              <tr>
                <th scope="row">Qoşul</th>
                <td>
                  <a
                    href={event.hangoutLink}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    Görüşə qoşul
                  </a>
                </td>
              </tr>
            )}
            {event.htmlLink && (
              <tr>
                <th scope="row">Təqvim</th>
                <td>
                  <a
                    href={event.htmlLink}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    Google Calendar-da aç
                  </a>
                </td>
              </tr>
            )}
          </tbody>
        </table>

        {details?.location && !event.hangoutLink && (
          <p className="hint">Fiziki görüş — onlayn link yoxdur.</p>
        )}
        {!event.hangoutLink && !details?.location && (
          <p className="hint">Google Meet linki hələ yaradılır və ya mövcud deyil.</p>
        )}
        {meta?.demo && !event.htmlLink && (
          <p className="hint">Təqvim linki demo rejimdə yoxdur.</p>
        )}
      </div>
    </div>
  );
}

function MeetingsCard({ meetings }) {
  const today = new Date();

  const upcoming = (meetings || [])
    .filter((meeting) => {
      const meetingDate = new Date(`${meeting.date}T${meeting.time}:00+04:00`);

      return meetingDate >= today;
    })
    .sort((a, b) => `${a.date}T${a.time}`.localeCompare(`${b.date}T${b.time}`));

  const recent = [...(meetings || [])]
    .sort((a, b) => {
      const timeA = a.createdAt?.toMillis?.() ?? a.createdAt ?? 0;
      const timeB = b.createdAt?.toMillis?.() ?? b.createdAt ?? 0;

      return timeB - timeA;
    })
    .slice(0, 5);

  if (!meetings || meetings.length === 0) {
    return (
      <div className="msg assistant">
        <div className="card">
          <div className="card-head">
            <span className="card-icon">
              <FiCalendar />
            </span>
            <h3>Görüşlərim</h3>
          </div>
          <p className="hint">Hələ görüş yoxdur.</p>
        </div>
      </div>
    );
  }

  return (
    <div className="msg assistant">
      <div className="card">
        <div className="card-head">
          <span className="card-icon">
            <FiCalendar />
          </span>
          <h3>Görüşlərim ({meetings.length})</h3>
        </div>

        <p className="hint">Yaxınlaşan görüşlər</p>
        {upcoming.length === 0 ? (
          <p className="hint">Yaxınlaşan görüş yoxdur.</p>
        ) : (
          <div className="meeting-list">
            {upcoming.slice(0, 5).map((meeting) => (
              <MeetingRow key={meeting.id} meeting={meeting} />
            ))}
          </div>
        )}

        <p className="hint">Son fəaliyyət</p>
        <div className="meeting-list">
          {recent.map((meeting) => (
            <MeetingRow key={meeting.id} meeting={meeting} />
          ))}
        </div>

        <p>
          <Link to="/meetings">Hamısını gör, düzəliş et və ya sil →</Link>
        </p>
      </div>
    </div>
  );
}

function MeetingRow({ meeting }) {
  return (
    <div className="meeting-item">
      <strong>
        {meeting.title || `${meeting.participant || "İştirakçı"} ilə görüş`}
        {meeting.status && (
          <span
            className={`status-pill ${meeting.status === "demo" ? "demo" : "created"}`}
          >
            {meeting.status === "demo" ? "DEMO" : "YARADILDI"}
          </span>
        )}
      </strong>
      <span>
        {meeting.date}, {meeting.time}
        {meeting.duration ? ` (${meeting.duration} dəq)` : ""}
      </span>
      <span>
        {meeting.participant}
        {meeting.email ? ` (${meeting.email})` : ""}
      </span>
      <span>{meeting.location || meeting.platform || ""}</span>
      {meeting.meetLink && (
        <a href={meeting.meetLink} target="_blank" rel="noopener noreferrer">
          Görüşə qoşul
        </a>
      )}
    </div>
  );
}

export default Chat;

