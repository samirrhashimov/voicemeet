import { useState, useEffect, useRef } from "react";
import {
  FiCalendar,
  FiCheck,
  FiCopy,
  FiEdit2,
  FiMic,
  FiSend,
  FiTrash2,
} from "react-icons/fi";
import { toast } from "react-toastify";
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
  classifyIntentRemote,
  createMeetingRemote,
  deleteMeetingRemote,
  getMeetingsRemote,
  isBackendUnreachable,
  parseMeetingRemote,
  updateMeetingByIdRemote,
  updateMeetingRemote,
} from "../services/api";

import { auth } from "../firebase/config";
import {
  deleteMeeting,
  getMeetings,
  saveMeeting,
  updateMeeting,
} from "../firebase/meetingService";
import {
  syncCalendarDelete,
  syncCalendarUpdate,
} from "../services/calendarSync";
import {
  bakuTodayIso,
  fetchCalendarEvents,
  formatMeetingsText,
  getUpcoming,
  mergeMeetings,
  normalizeCalendarEvents,
} from "../services/calendarRead";
import {
  CHANGE_LABELS,
  classifyLocal,
  describeChanges,
  findTargetMeeting,
  formatChangeValue,
  isListIntent,
  parseEditChanges,
  parseMeetingReference,
} from "../services/chatCommands";
import { validateMeetingForm } from "../services/validation";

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
  pendingAction: null,
  pendingTargetFor: null,
};

const HELP_TEXT =
  "Mən görüş köməkçisiyəm. Məs: “Sabah saat 10-da Elvinlə görüş yarat”, “Sabahkı görüşlərim” və ya “2-ci görüşü sil”.";

// Backend əlçatmazdırsa və ya Firestore-u qoşulmayıbsa (503)
// birbaşa Firestore rejiminə keçirik.
const shouldUseLocal = (error) =>
  isBackendUnreachable(error) || error?.status === 503;

// Tarix filtrlənmiş siyahının başlığı ("Sabahkı", "Bugünkü" və ya tarix).
function filterLabels(dateFilter) {
  if (!dateFilter) return { title: null, emptyText: null };

  const today = bakuTodayIso();
  const [y, m, d] = today.split("-").map(Number);
  const tomorrow = new Date(Date.UTC(y, m - 1, d));
  tomorrow.setUTCDate(tomorrow.getUTCDate() + 1);
  const tomorrowIso = tomorrow.toISOString().slice(0, 10);

  if (dateFilter === today) {
    return { title: "Bugünkü görüşlərin", emptyText: "Bu gün görüşün yoxdur." };
  }

  if (dateFilter === tomorrowIso) {
    return { title: "Sabahkı görüşlərin", emptyText: "Sabah görüşün yoxdur." };
  }

  const when = formatAzDate(dateFilter);

  return {
    title: `Görüşlərin — ${when}`,
    emptyText: `${when} görüşün yoxdur.`,
  };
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
  const pendingAction = chat.pendingAction ?? null;
  const pendingTargetFor = chat.pendingTargetFor ?? null;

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
  const setPendingAction = makeSetter("pendingAction");
  const setPendingTargetFor = makeSetter("pendingTargetFor");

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
    setPendingTargetFor(null);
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

  // Göndər: təsdiq kartı, yaratma axını və ya AI/lokal təsnifatla yönləndirmə.
  // "Görüşü ləğv et" silmədir — təsnifat ləğv sözündən əvvəl yoxlanılır.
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

    if (pendingAction) {
      if (isCancelIntent(text)) {
        cancelPendingAction();
      } else if (isConfirmIntent(text)) {
        await confirmPendingAction();
      } else if (pendingAction.type === "edit") {
        await updatePendingEdit(text);
      } else {
        pushMessage({
          role: "assistant",
          kind: "text",
          text: "Silməni təsdiqləmək üçün “bəli”, imtina üçün “ləğv et” yazın.",
        });
      }
    } else if (hasFlow && isCancelIntent(text)) {
      cancelMeeting();
    } else if (!hasFlow && isCancelIntent(text)) {
      setPendingTargetFor(null);
      pushMessage({
        role: "assistant",
        kind: "text",
        text: "Hazırda yaradılan görüş yoxdur.",
      });
    } else if (!hasFlow) {
      await handleClassified(text);
    } else if (isListIntent(text)) {
      const { dateFilter } = classifyLocal(text);
      await showMeetings(dateFilter);
    } else if (pendingField) {
      await submitAnswer(text);
    } else {
      await submitCorrection(text);
    }
  };

  // Niyyət təsnifatı: əvvəlcə AI (kontekstlə), alınmasa lokal qaydalar.
  const classifyWithContext = async (text) => {
    const lastAssistant = [...messages]
      .reverse()
      .find((item) => item.role === "assistant" && item.text)?.text;
    const context = {
      lastAssistant: lastAssistant ? lastAssistant.slice(0, 400) : null,
      awaitingTarget: pendingTargetFor,
    };

    try {
      const remote = await classifyIntentRemote(text, context);
      if (remote?.intent) return remote;
    } catch {
      // Backend əlçatmazdır — lokal qaydalara keçirik.
    }

    return classifyLocal(text, context);
  };

  // Sərbəst mesaj: niyyətə görə siyahı/dəyiş/sil/yarat/kömək.
  const handleClassified = async (text) => {
    setIsWorking(true);

    try {
      const cls = await classifyWithContext(text);

      if (cls.intent === "list") {
        await showMeetings(cls.dateFilter);
      } else if (cls.intent === "delete") {
        await handleDeleteRequest(text, cls);
      } else if (cls.intent === "edit") {
        await handleEditRequest(text, cls);
      } else if (cls.intent === "cancel") {
        setPendingTargetFor(null);
        pushMessage({
          role: "assistant",
          kind: "text",
          text: "Hazırda yaradılan görüş yoxdur.",
        });
      } else if (cls.intent === "other") {
        pushMessage({ role: "assistant", kind: "text", text: HELP_TEXT });
      } else {
        await analyzeCommand(text);
      }
    } finally {
      setIsWorking(false);
    }
  };

  // Yeni əmri analiz etmək (əvvəlcə backend, əlçatmazdırsa lokal).
  // Kart göstərilmir — çatışmayanlar tək-tək soruşulur.
  const analyzeCommand = async (command) => {
    setIsWorking(true);
    setPendingTargetFor(null);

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

  // Yaddaş + Google Təqvim birləşmiş siyahısı (təkrarlar çıxılır).
  const loadUnifiedMeetings = async () => {
    let dbMeetings;

    try {
      const idToken = await auth.currentUser?.getIdToken();
      ({ meetings: dbMeetings } = await getMeetingsRemote(idToken));
    } catch (backendError) {
      if (!shouldUseLocal(backendError)) {
        throw backendError;
      }

      dbMeetings = await getMeetings();
    }

    let calendarMeetings = [];
    let calendarError = null;

    if (accessToken) {
      try {
        const items = await fetchCalendarEvents(accessToken, {
          maxResults: 20,
        });
        calendarMeetings = normalizeCalendarEvents(items);
      } catch (err) {
        calendarError = err.message;
      }
    }

    const merged = mergeMeetings(dbMeetings, calendarMeetings);

    return { upcoming: getUpcoming(merged), calendarError };
  };

  // Yaxınlaşan görüşləri chat-a yazmaq: nömrəli mətn + kart.
  // dateFilter varsa ("sabahkı") yalnız o gün göstərilir.
  const showMeetings = async (dateFilter = null) => {
    setIsWorking(true);

    try {
      const { upcoming, calendarError } = await loadUnifiedMeetings();
      const list = dateFilter
        ? upcoming.filter((meeting) => meeting.date === dateFilter)
        : upcoming;
      const { title, emptyText } = filterLabels(dateFilter);

      pushMessage({
        role: "assistant",
        kind: "text",
        text: formatMeetingsText(list, {
          calendarConnected: Boolean(accessToken),
          title: title ? `${title} (${list.length})` : null,
          emptyText,
        }),
      });

      if (list.length > 0) {
        pushMessage({ role: "assistant", kind: "meetings", meetings: list });
      }

      if (calendarError) {
        pushMessage({
          role: "assistant",
          kind: "text",
          text: `Qeyd: Təqvimdən oxumaq alınmadı (${calendarError}) — yaddaşdakı siyahı göstərilir.`,
        });
      }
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

  // Düzəliş istəyi: hədəf tapılır, dəyişiklik çıxarılır, təsdiq kartı çıxır.
  const handleEditRequest = async (text, cls = null) => {
    setIsWorking(true);

    try {
      const { upcoming } = await loadUnifiedMeetings();

      if (upcoming.length === 0) {
        setPendingTargetFor(null);
        pushMessage({
          role: "assistant",
          kind: "text",
          text: "Dəyişmək üçün yaxınlaşan görüş tapılmadı.",
        });
        return;
      }

      const ref = parseMeetingReference(text);
      if (cls?.targetIndex) ref.index = cls.targetIndex;
      if (cls?.targetLast) ref.last = true;
      const { meeting, candidates } = findTargetMeeting(upcoming, ref);

      if (!meeting) {
        setPendingTargetFor("edit");
        pushMessage({
          role: "assistant",
          kind: "text",
          text:
            candidates.length > 1
              ? `Bir neçə uyğun görüş var — nömrə ilə dəqiqləşdirin:\n${formatMeetingsText(upcoming, { calendarConnected: Boolean(accessToken) })}`
              : `Hansı görüşü dəyişim?\n${formatMeetingsText(upcoming, { calendarConnected: Boolean(accessToken) })}`,
        });
        return;
      }

      setPendingTargetFor(null);

      const changes = parseEditChanges(text, meeting);

      if (Object.keys(changes).length === 0) {
        setPendingAction({ type: "edit", meeting, changes: {} });
        pushMessage({
          role: "assistant",
          kind: "text",
          text: `“${meeting.title || "Görüş"}” görüşündə nəyi dəyişim? Məs: tarix, saat, müddət, iştirakçı və ya məkan.`,
          stoppable: true,
        });
        return;
      }

      setPendingAction({ type: "edit", meeting, changes });
      pushActionConfirm("edit-confirm", { meeting, changes });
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

  // Silmə istəyi: hədəf tapılır, təsdiq kartı çıxır.
  const handleDeleteRequest = async (text, cls = null) => {
    setIsWorking(true);

    try {
      const { upcoming } = await loadUnifiedMeetings();

      if (upcoming.length === 0) {
        setPendingTargetFor(null);
        pushMessage({
          role: "assistant",
          kind: "text",
          text: "Silmək üçün yaxınlaşan görüş tapılmadı.",
        });
        return;
      }

      const ref = parseMeetingReference(text);
      if (cls?.targetIndex) ref.index = cls.targetIndex;
      if (cls?.targetLast) ref.last = true;
      const { meeting, candidates } = findTargetMeeting(upcoming, ref);

      if (!meeting) {
        setPendingTargetFor("delete");
        pushMessage({
          role: "assistant",
          kind: "text",
          text:
            candidates.length > 1
              ? `Bir neçə uyğun görüş var — nömrə ilə dəqiqləşdirin:\n${formatMeetingsText(upcoming, { calendarConnected: Boolean(accessToken) })}`
              : `Hansı görüşü silim?\n${formatMeetingsText(upcoming, { calendarConnected: Boolean(accessToken) })}`,
        });
        return;
      }

      setPendingTargetFor(null);
      setPendingAction({ type: "delete", meeting });
      pushActionConfirm("delete-confirm", { meeting });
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

  // Düzəliş/silmə təsdiq kartı — köhnə kart varsa köhnəlir.
  const pushActionConfirm = (kind, payload) => {
    if (activeId) {
      updateMessage(activeId, { status: "superseded" });
    }

    const id = nextId();

    setMessages((prev) => [
      ...prev,
      { id, role: "assistant", kind, ...payload, status: "active" },
    ]);
    setActiveId(id);
  };

  // Təsdiq gözləyən düzəlişə əlavə mətn: dəyişikliklər birləşir.
  const updatePendingEdit = async (text) => {
    const { meeting, changes } = pendingAction;
    const more = parseEditChanges(text, meeting);
    const merged = { ...changes };

    for (const [field, value] of Object.entries(more)) {
      if ((value ?? null) === (meeting[field] ?? null)) {
        delete merged[field];
      } else {
        merged[field] = value;
      }
    }

    if (Object.keys(merged).length === 0) {
      pushMessage({
        role: "assistant",
        kind: "text",
        text: "Başa düşmədim — nəyi dəyişim? Məs: “saat 5-ə keçir” və ya “müddəti 45 dəqiqə et”.",
        stoppable: true,
      });
      return;
    }

    setPendingAction({ type: "edit", meeting, changes: merged });
    pushActionConfirm("edit-confirm", { meeting, changes: merged });
  };

  // Siyahıdakı sil düyməsi: mətnsiz birbaşa təsdiq kartı çıxarır.
  const requestDeleteMeeting = (meeting) => {
    if (!meeting || isWorking) return;

    if (pendingAction || meetingDetails) {
      toast.info("Əvvəlcə hazırkı əməliyyatı bitir.");
      return;
    }

    setPendingAction({ type: "delete", meeting });
    pushActionConfirm("delete-confirm", { meeting });
  };

  const cancelPendingAction = () => {
    if (!pendingAction) return;
    if (activeId) {
      updateMessage(activeId, { status: "cancelled" });
    }
    pushMessage({
      role: "assistant",
      kind: "text",
      text:
        pendingAction.type === "delete"
          ? "Silmə ləğv edildi."
          : "Düzəliş ləğv edildi.",
    });
    setPendingAction(null);
  };

  // Təsdiqlənmiş düzəliş/silməni tətbiq etmək (yaddaş + təqvim).
  const confirmPendingAction = async () => {
    if (!pendingAction || isWorking) return;

    const action = pendingAction;

    if (action.type === "edit") {
      const changes = action.changes || {};

      if (Object.keys(changes).length === 0) {
        pushMessage({
          role: "assistant",
          kind: "text",
          text: "Dəyişiklik yoxdur — nəyi dəyişim?",
          stoppable: true,
        });
        return;
      }

      const validationError = validateMeetingForm({
        ...action.meeting,
        ...changes,
      });

      if (validationError) {
        pushMessage({
          role: "assistant",
          kind: "error",
          text: validationError,
        });
        return;
      }
    }

    setIsWorking(true);

    try {
      const calendarOnly = action.meeting.source === "calendar";

      if (action.type === "edit") {
        if (!calendarOnly) {
          try {
            const idToken = await auth.currentUser?.getIdToken();
            await updateMeetingByIdRemote(
              action.meeting.id,
              action.changes,
              idToken
            );
          } catch (backendError) {
            if (!shouldUseLocal(backendError)) {
              throw backendError;
            }

            await updateMeeting(action.meeting.id, action.changes);
          }
        }

        const sync = await syncCalendarUpdate(action.meeting, action.changes);

        if (activeId) {
          updateMessage(activeId, { status: "done" });
        }

        const summary = describeChanges(action.changes);
        let text = `“${action.meeting.title || "Görüş"}” yeniləndi${summary ? `: ${summary}` : "."}`;

        if (sync.status === "no-token" || sync.status === "error") {
          text += ` ${sync.message || "Təqvimdəki tədbir dəyişmədi."}`;
        }

        pushMessage({ role: "assistant", kind: "text", text });
        toast.success("Görüş yeniləndi.");
      } else {
        if (!calendarOnly) {
          try {
            const idToken = await auth.currentUser?.getIdToken();
            await deleteMeetingRemote(action.meeting.id, idToken);
          } catch (backendError) {
            if (!shouldUseLocal(backendError)) {
              throw backendError;
            }

            await deleteMeeting(action.meeting.id);
          }
        }

        const sync = await syncCalendarDelete(action.meeting);

        if (activeId) {
          updateMessage(activeId, { status: "done" });
        }

        let text = `“${action.meeting.title || "Görüş"}” silindi.`;

        if (sync.status === "no-token" || sync.status === "error") {
          text += ` ${sync.message || "Təqvimdəki tədbiri əl ilə silin."}`;
        }

        pushMessage({ role: "assistant", kind: "text", text });
        toast.success("Görüş silindi.");
      }

      setPendingAction(null);
    } catch (err) {
      pushMessage({
        role: "assistant",
        kind: "error",
        text: err.message || "Əməliyyatı yerinə yetirmək mümkün olmadı.",
      });
    } finally {
      setIsWorking(false);
    }
  };

  const answering = Boolean(
    (meetingDetails && pendingField) || pendingAction || pendingTargetFor
  );

  const handleStop = () => {
    if (pendingAction) {
      cancelPendingAction();
    } else {
      cancelMeeting();
    }
  };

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
              onStop={handleStop}
              onConfirmAction={confirmPendingAction}
              onCancelAction={cancelPendingAction}
              onDeleteMeeting={requestDeleteMeeting}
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
        (m, index) =>
          `${index + 1}. ${m.title || "Görüş"} — ${m.date}${m.time ? `, ${m.time}` : ""}${m.duration ? ` (${m.duration} dəq)` : ""}`
      )
      .join("\n");
  }

  if (message.kind === "edit-confirm" && message.meeting) {
    const rows = Object.entries(message.changes || {}).map(
      ([field, value]) =>
        `${CHANGE_LABELS[field] || field}: ${formatChangeValue(field, message.meeting[field])} → ${formatChangeValue(field, value)}`
    );
    return ["Düzəliş təsdiqi", message.meeting.title || "Görüş", ...rows].join(
      "\n"
    );
  }

  if (message.kind === "delete-confirm" && message.meeting) {
    const m = message.meeting;
    return `Silmə təsdiqi\n${m.title || "Görüş"} — ${m.date}${m.time ? `, ${m.time}` : ""}`;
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
  onStop,
  onConfirmAction,
  onCancelAction,
  onDeleteMeeting,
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
        <p style={{ whiteSpace: "pre-line" }}>{message.text}</p>
        <div className="msg-actions">
          {message.stoppable && isLatest && (
            <button
              type="button"
              className="stop-link"
              onClick={onStop}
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

  if (message.kind === "edit-confirm") {
    return (
      <div className="msg assistant">
        <EditConfirmCard
          meeting={message.meeting}
          changes={message.changes}
          status={message.status}
          isWorking={isWorking}
          onConfirm={onConfirmAction}
          onCancel={onCancelAction}
        />
        <div className="msg-actions">
          <CopyButton text={messageToText(message)} />
        </div>
      </div>
    );
  }

  if (message.kind === "delete-confirm") {
    return (
      <div className="msg assistant">
        <DeleteConfirmCard
          meeting={message.meeting}
          status={message.status}
          isWorking={isWorking}
          onConfirm={onConfirmAction}
          onCancel={onCancelAction}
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
        <MeetingsCard
          meetings={message.meetings}
          disabled={isWorking}
          onDelete={onDeleteMeeting}
        />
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

function EditConfirmCard({
  meeting,
  changes,
  status,
  isWorking,
  onConfirm,
  onCancel,
}) {
  const live = status === "active";
  const entries = Object.entries(changes || {});

  return (
    <div className="msg assistant">
      <div className="card">
        <div className="card-head">
          <span className="card-icon">
            <FiEdit2 />
          </span>
          <h3>Düzəlişi təsdiqlə</h3>
          {status === "done" && (
            <span className="status-pill created">YENİLƏNDİ</span>
          )}
          {status === "cancelled" && (
            <span className="status-pill demo">LƏĞV EDİLDİ</span>
          )}
        </div>

        <p className="confirm-title">{meeting?.title || "Görüş"}</p>

        <table className="confirm-table">
          <tbody>
            {entries.map(([field, value]) => (
              <tr key={field}>
                <th scope="row">{CHANGE_LABELS[field] || field}</th>
                <td>
                  {formatChangeValue(field, meeting?.[field])}
                  {" → "}
                  <strong>{formatChangeValue(field, value)}</strong>
                </td>
              </tr>
            ))}
          </tbody>
        </table>

        {live ? (
          <div className="confirm-foot">
            <p className="hint">
              Təsdiqləsən həm yaddaşda, həm də Google Təqvimdə yenilənəcək.
            </p>
            <button
              className="btn btn-primary btn-block"
              onClick={onConfirm}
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

function DeleteConfirmCard({
  meeting,
  status,
  isWorking,
  onConfirm,
  onCancel,
}) {
  const live = status === "active";

  return (
    <div className="msg assistant">
      <div className="card">
        <div className="card-head">
          <span className="card-icon danger">
            <FiTrash2 />
          </span>
          <h3>Silməni təsdiqlə</h3>
          {status === "done" && (
            <span className="status-pill demo">SİLİNDİ</span>
          )}
          {status === "cancelled" && (
            <span className="status-pill demo">LƏĞV EDİLDİ</span>
          )}
        </div>

        <p className="confirm-title">{meeting?.title || "Görüş"}</p>

        <table className="confirm-table">
          <tbody>
            <tr>
              <th scope="row">Tarix</th>
              <td>{formatAzDate(meeting?.date)}</td>
            </tr>
            {meeting?.time && (
              <tr>
                <th scope="row">Saat</th>
                <td>{formatTimeRange(meeting.time, meeting.duration)}</td>
              </tr>
            )}
            {meeting?.participant && (
              <tr>
                <th scope="row">İştirakçı</th>
                <td>{meeting.participant}</td>
              </tr>
            )}
            {(meeting?.location || meeting?.platform) && (
              <tr>
                <th scope="row">Məkan</th>
                <td>{meeting.location || meeting.platform}</td>
              </tr>
            )}
          </tbody>
        </table>

        {live ? (
          <div className="confirm-foot">
            <button
              className="btn btn-danger btn-block"
              onClick={onConfirm}
              disabled={isWorking}
            >
              {isWorking && (
                <span className="btn-spinner" aria-hidden="true" />
              )}
              Bəli, sil
            </button>
            <button className="btn-text" onClick={onCancel} disabled={isWorking}>
              Ləğv et
            </button>
          </div>
        ) : (
          <p className="hint">
            {status === "done"
              ? "Silindi."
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

function MeetingsCard({ meetings, disabled, onDelete }) {
  const list = meetings || [];

  if (list.length === 0) {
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
          <h3>Yaxınlaşan görüşlər ({list.length})</h3>
        </div>

        <div className="meeting-list">
          {list.map((meeting, index) => (
            <MeetingRow
              key={meeting.id}
              index={index}
              meeting={meeting}
              disabled={disabled}
              onDelete={onDelete}
            />
          ))}
        </div>
      </div>
    </div>
  );
}

function MeetingRow({ index, meeting, disabled, onDelete }) {
  return (
    <div className="meeting-item">
      <div className="meeting-item-head">
        <strong>
          {index + 1}.{" "}
          {meeting.title || `${meeting.participant || "İştirakçı"} ilə görüş`}
          {meeting.source === "calendar" && (
            <span className="status-pill demo">TƏQVİM</span>
          )}
          {meeting.status === "demo" && (
            <span className="status-pill demo">DEMO</span>
          )}
        </strong>
        {onDelete && (
          <button
            type="button"
            className="meeting-del"
            onClick={() => onDelete(meeting)}
            disabled={disabled}
            title="Görüşü sil"
          >
            <FiTrash2 />
          </button>
        )}
      </div>
      <span>
        {meeting.date}
        {meeting.time ? `, ${meeting.time}` : ""}
        {meeting.duration ? ` (${meeting.duration} dəq)` : ""}
      </span>
      {(meeting.participant || meeting.email) && (
        <span>
          {meeting.participant}
          {meeting.email ? ` (${meeting.email})` : ""}
        </span>
      )}
      {(meeting.location || meeting.platform) && (
        <span>{meeting.location || meeting.platform}</span>
      )}
      {meeting.meetLink && (
        <a href={meeting.meetLink} target="_blank" rel="noopener noreferrer">
          Görüşə qoşul
        </a>
      )}
    </div>
  );
}

export default Chat;

