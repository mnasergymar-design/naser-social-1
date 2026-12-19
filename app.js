
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const SUPABASE_URL = "https://euhoritaozmchhsllqbp.supabase.co";
const SUPABASE_ANON_KEY = "sb_publishable_3ZQk9T6x0ubLm6jqSMeZyA_iWTWAnBh";

const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

// عناصر تسجيل الدخول
const message = document.querySelector("#message");
const loginForm = document.querySelector("#loginForm");
const registerForm = document.querySelector("#registerForm");
const tabs = [...document.querySelectorAll(".tab")];
const authTabs = document.querySelector(".tabs");
const pinSetupForm = document.querySelector("#pinSetupForm");
let pendingPinSession = null;
const authView = document.querySelector("#authView");
const chatView = document.querySelector("#chatView");
const logoutBtn = document.querySelector("#logoutBtn");

// عناصر المحادثات
const newChatBtn = document.querySelector("#newChatBtn");
const conversationList = document.querySelector("#conversationList");
const chatSearch = document.querySelector("#chatSearch");
const chatWelcome = document.querySelector("#chatWelcome");
const activeConversation = document.querySelector("#activeConversation");
const conversationTitle = document.querySelector("#conversationTitle");
const conversationSubtitle = document.querySelector("#conversationSubtitle");
const messagesList = document.querySelector("#messagesList");
const messageForm = document.querySelector("#messageForm");
const messageInput = document.querySelector("#messageInput");
const sendMessageBtn = document.querySelector("#sendMessageBtn");
const imageFileInput = document.querySelector("#imageFileInput");
const attachImageBtn = document.querySelector("#attachImageBtn");
const recordAudioBtn = document.querySelector("#recordAudioBtn");
const uploadStatus = document.querySelector("#uploadStatus");
let mediaRecorder = null;
let mediaStream = null;
let audioChunks = [];
let mediaBusy = false;
let pendingAudioBlob = null;
let pendingAudioUrl = null;
const audioPreview = document.querySelector("#audioPreview");
const audioPreviewPlayer = document.querySelector("#audioPreviewPlayer");
const sendAudioPreviewBtn = document.querySelector("#sendAudioPreviewBtn");
const cancelAudioPreviewBtn = document.querySelector("#cancelAudioPreviewBtn");

let currentUser = null;
let currentConversation = null;
let conversations = [];
let realtimeChannel = null;
let searchTimer = null;
let modalMode = "private";
let selectedUsers = new Set();
let replyTarget = null;
let sendingMessage = false;

// إنشاء معرّف الجهاز
function deviceId() {
  let id = localStorage.getItem("nasser_social_device");

  if (!id) {
    id = crypto.randomUUID() + "-" + crypto.randomUUID();
    localStorage.setItem("nasser_social_device", id);
  }

  return id;
}

function headers(token = null) {
  const result = {
    "Content-Type": "application/json",
    "X-Device-Id": deviceId()
  };

  if (token) {
    result.Authorization = `Bearer ${token}`;
  }

  return result;
}

function say(text, error = false) {
  if (!message) return;

  message.textContent = text;
  message.style.color = error ? "#ff8989" : "#f0c66b";
}

function chatNotice(text, error = false) {
  let notice = document.querySelector("#chatNotice");

  if (!notice) {
    notice = document.createElement("p");
    notice.id = "chatNotice";
    notice.style.cssText =
      "font-size:12px;line-height:1.7;margin:12px 0;color:#d8b45a";
    document.querySelector(".sidebar").appendChild(notice);
  }

  notice.textContent = text;
  notice.style.color = error ? "#ff8989" : "#d8b45a";
}

function busy(form, value) {
  const button = form.querySelector('button[type="submit"]');

  if (!button) return;

  button.disabled = value;

  if (value) {
    button.textContent = "يرجى الانتظار...";
  } else {
    button.textContent =
      form === loginForm ? "دخول" :
      form === registerForm ? "إنشاء الحساب" :
      "إرسال";
  }
}

function showChat() {
  authView.classList.add("hidden");
  chatView.classList.remove("hidden");
}

function showLogin() {
  chatView.classList.add("hidden");
  authView.classList.remove("hidden");
  authTabs?.classList.remove("hidden");
  loginForm.classList.remove("hidden");
  registerForm.classList.add("hidden");
  pinSetupForm?.classList.add("hidden");
  pendingPinSession = null;
}

function showPinSetup(session) {
  pendingPinSession = session;
  authView.classList.remove("hidden");
  chatView.classList.add("hidden");
  authTabs?.classList.add("hidden");
  loginForm.classList.add("hidden");
  registerForm.classList.add("hidden");
  pinSetupForm.classList.remove("hidden");
  pinSetupForm.reset();
  say("هذا حساب قديم. أنشئ PIN من 6 أرقام لإكمال الدخول.");
}

async function enterChat(session) {
  currentUser = session.user;
  loginForm.reset();
  pinSetupForm.reset();
  pendingPinSession = null;
  showChat();
  await loadConversations();
  await refreshSocialBadges();
  chatNotice("مرحباً بك في Nasser Social.");
}

async function getSession() {
  const { data, error } = await supabase.auth.getSession();

  if (error) throw error;
  if (!data.session) throw new Error("يجب تسجيل الدخول.");

  return data.session;
}

async function checkDevice(accessToken) {
  const response = await fetch("/api/auth/device-check", {
    method: "POST",
    headers: headers(accessToken)
  });

  const result = await response.json();

  if (!response.ok) {
    throw new Error(result.error || "فشل التحقق من الجهاز.");
  }

  return result;
}

// طلبات الخادم
async function uploadStorageObject(bucket, path, file, accessToken, contentType) {
  // Use the browser's native fetch with Blob/File. This avoids Node-stream/TUS
  // adapters that can throw: "source object may only be an instance of Buffer or Readable".
  const encodedPath = path.split("/").map(encodeURIComponent).join("/");
  const response = await fetch(`${SUPABASE_URL}/storage/v1/object/${bucket}/${encodedPath}`, {
    method: "POST",
    headers: {
      apikey: SUPABASE_ANON_KEY,
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": contentType,
      "x-upsert": "false"
    },
    body: file
  });
  const raw = await response.text();
  let result = {};
  try { result = raw ? JSON.parse(raw) : {}; } catch { result = { message: raw }; }
  if (!response.ok) {
    throw new Error(result.message || result.error || result.error_description || `فشل رفع الملف (HTTP ${response.status}).`);
  }
  return result;
}

async function apiRequest(url, options = {}) {
  const session = await getSession();

  const response = await fetch(url, {
    ...options,
    headers: {
      ...headers(session.access_token),
      ...(options.headers || {})
    }
  });

  let result;

  try {
    result = await response.json();
  } catch {
    throw new Error("استجابة الخادم غير صالحة.");
  }

  if (!response.ok) {
    throw new Error(result.error || "تعذر تنفيذ الطلب.");
  }

  return result;
}

// التبديل بين تسجيل الدخول وإنشاء الحساب
tabs.forEach(tab => {
  tab.addEventListener("click", () => {
    tabs.forEach(item => {
      item.classList.toggle("active", item === tab);
    });

    loginForm.classList.toggle("hidden", tab.dataset.tab !== "login");
    registerForm.classList.toggle("hidden", tab.dataset.tab !== "register");

    say("");
  });
});

// إنشاء حساب
registerForm.addEventListener("submit", async event => {
  event.preventDefault();

  busy(registerForm, true);
  say("");

  const data = Object.fromEntries(new FormData(registerForm));

  try {
    const response = await fetch("/api/auth/register", {
      method: "POST",
      headers: headers(),
      body: JSON.stringify(data)
    });

    const result = await response.json();

    if (!response.ok) {
      throw new Error(result.error || "تعذر إنشاء الحساب.");
    }

    say("تم إنشاء الحساب بنجاح. يمكنك الآن تسجيل الدخول.");

    tabs[0].click();

    loginForm.elements.username.value = data.username.toLowerCase();

    registerForm.reset();

  } catch (error) {
    say(error.message || "حدث خطأ أثناء إنشاء الحساب.", true);

  } finally {
    busy(registerForm, false);
  }
});

// تسجيل الدخول باسم المستخدم وكلمة المرور وPIN.
loginForm.addEventListener("submit", async event => {
  event.preventDefault();
  busy(loginForm, true);
  say("");
  const data = Object.fromEntries(new FormData(loginForm));
  try {
    const response = await fetch("/api/auth/login", {
      method: "POST",
      headers: headers(),
      body: JSON.stringify(data)
    });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || "تعذر تسجيل الدخول.");

    const { error } = await supabase.auth.signInWithPassword({
      email: result.email,
      password: data.password
    });
    if (error) throw error;
    const session = await getSession();
    const status = await checkDevice(session.access_token);
    if (result.needsPinSetup || status.needsPinSetup) {
      showPinSetup(session);
      return;
    }
    await enterChat(session);
  } catch (error) {
    await supabase.auth.signOut();
    say(error.message || "اسم المستخدم أو كلمة المرور أو PIN غير صحيح.", true);
  } finally {
    busy(loginForm, false);
  }
});

// إعداد PIN للحسابات القديمة عند أول دخول بعد التحديث.
pinSetupForm.addEventListener("submit", async event => {
  event.preventDefault();
  const data = Object.fromEntries(new FormData(pinSetupForm));
  const button = pinSetupForm.querySelector('button[type="submit"]');
  button.disabled = true;
  button.textContent = "جارٍ حفظ PIN...";
  try {
    if (data.pin !== data.confirmPin) throw new Error("الرقمان السريان غير متطابقين.");
    if (!pendingPinSession) throw new Error("انتهت جلسة الدخول. سجّل الدخول مجدداً.");
    const response = await fetch("/api/auth/set-pin", {
      method: "POST",
      headers: headers(pendingPinSession.access_token),
      body: JSON.stringify(data)
    });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || "تعذر حفظ PIN.");
    await enterChat(pendingPinSession);
  } catch (error) {
    say(error.message || "تعذر حفظ PIN.", true);
  } finally {
    button.disabled = false;
    button.textContent = "حفظ PIN والمتابعة";
  }
});

// استعادة الجلسة بعد إعادة فتح الموقع.
async function restoreSession() {
  try {
    const { data, error } = await supabase.auth.getSession();
    if (error) throw error;
    if (!data.session) {
      showLogin();
      return;
    }
    const status = await checkDevice(data.session.access_token);
    if (status.needsPinSetup) {
      showPinSetup(data.session);
      return;
    }
    await enterChat(data.session);
  } catch (error) {
    await supabase.auth.signOut();
    currentUser = null;
    showLogin();
    say(error.message || "انتهت الجلسة. سجّل الدخول مجدداً.", true);
  }
}

// تسجيل الخروج
logoutBtn.addEventListener("click", async () => {
  logoutBtn.disabled = true;

  try {
    if (realtimeChannel) {
      await supabase.removeChannel(realtimeChannel);
      realtimeChannel = null;
    }

    await supabase.auth.signOut();

    currentUser = null;
    currentConversation = null;
    conversations = [];

    showLogin();
    say("تم تسجيل الخروج بنجاح.");

  } catch (error) {
    say("تعذر تسجيل الخروج.", true);

  } finally {
    logoutBtn.disabled = false;
  }
});

// إنشاء نافذة البحث عن الأعضاء
function createChatModal() {
  if (document.querySelector("#chatModal")) return;

  const modal = document.createElement("div");
  modal.id = "chatModal";
  modal.className = "chat-modal hidden";

  const content = document.createElement("div");
  content.className = "chat-modal-content";

  content.innerHTML = `
    <h2>محادثة جديدة</h2>

    <div style="display:flex;gap:8px;margin-bottom:12px">
      <button type="button" id="privateModeBtn">محادثة خاصة</button>
      <button type="button" id="groupModeBtn">مجموعة</button>
    </div>

    <input id="memberSearchInput"
      type="search"
      placeholder="ابحث باسم المستخدم..."
      autocomplete="off">

    <div id="groupTitleArea" class="hidden">
      <input id="groupTitleInput"
        type="text"
        maxlength="80"
        placeholder="اسم المجموعة">
    </div>

    <p id="modalStatus"
      style="font-size:12px;color:#9ba9bc"></p>

    <div id="memberResults"></div>

    <button type="button" id="createSelectedBtn"
      style="display:none;width:100%;margin-top:15px;padding:12px;border:0;border-radius:10px;background:#d8b45a;color:#17130a;font-weight:bold">
      إنشاء المجموعة
    </button>

    <button type="button" id="closeChatModal"
      style="width:100%;margin-top:12px;padding:10px;border:1px solid #26364d;border-radius:10px;background:#17263d;color:white">
      إغلاق
    </button>
  `;

  modal.appendChild(content);
  document.body.appendChild(modal);

  modal.addEventListener("click", event => {
    if (event.target === modal) closeChatModal();
  });

  document.querySelector("#closeChatModal")
    .addEventListener("click", closeChatModal);

  document.querySelector("#privateModeBtn")
    .addEventListener("click", () => setModalMode("private"));

  document.querySelector("#groupModeBtn")
    .addEventListener("click", () => setModalMode("group"));

  document.querySelector("#memberSearchInput")
    .addEventListener("input", handleMemberSearch);

  document.querySelector("#createSelectedBtn")
    .addEventListener("click", createGroup);
}

function openChatModal() {
  createChatModal();

  selectedUsers.clear();
  setModalMode("private");

  document.querySelector("#memberSearchInput").value = "";
  document.querySelector("#memberResults").replaceChildren();
  document.querySelector("#modalStatus").textContent =
    "اكتب اسم المستخدم للبحث عن عضو.";

  document.querySelector("#chatModal").classList.remove("hidden");
  document.querySelector("#memberSearchInput").focus();
}

function closeChatModal() {
  document.querySelector("#chatModal")?.classList.add("hidden");
}

function setModalMode(mode) {
  modalMode = mode;
  selectedUsers.clear();

  document.querySelector("#privateModeBtn").style.border =
    mode === "private" ? "1px solid #d8b45a" : "1px solid #26364d";

  document.querySelector("#groupModeBtn").style.border =
    mode === "group" ? "1px solid #d8b45a" : "1px solid #26364d";

  document.querySelector("#groupTitleArea")
    .classList.toggle("hidden", mode !== "group");

  document.querySelector("#createSelectedBtn")
    .style.display = mode === "group" ? "block" : "none";

  document.querySelector("#modalStatus").textContent =
    mode === "private"
      ? "ابحث عن عضو ثم اضغط بدء المحادثة."
      : "ابحث واختر عضوين أو أكثر لإنشاء مجموعة.";

  document.querySelector("#memberResults").replaceChildren();

  if (mode === "group") {
    handleMemberSearch();
  }
}

// البحث عن الأعضاء
function handleMemberSearch() {
  clearTimeout(searchTimer);

  searchTimer = setTimeout(async () => {
    const query = document.querySelector("#memberSearchInput").value.trim();
    const results = document.querySelector("#memberResults");
    const status = document.querySelector("#modalStatus");

    results.replaceChildren();

    if (query.length < 2) {
      status.textContent = "اكتب حرفين على الأقل.";
      return;
    }

    status.textContent = "جارٍ البحث...";

    try {
      const result = await apiRequest(
        `/api/chat/search?q=${encodeURIComponent(query)}`
      );

      status.textContent = result.users.length
        ? `تم العثور على ${result.users.length} عضو.`
        : "لم يتم العثور على أعضاء.";

      renderMemberResults(result.users || []);

    } catch (error) {
      status.textContent = error.message;
    }
  }, 350);
}

function renderMemberResults(users) {
  const results = document.querySelector("#memberResults");
  results.replaceChildren();

  users.forEach(user => {
    const item = document.createElement("div");
    item.className = "user-result";

    const info = document.createElement("div");

    const name = document.createElement("strong");
    name.textContent = user.display_name || user.username;

    const username = document.createElement("small");
    username.textContent = `@${user.username}`;

    info.append(name, username);

    if (modalMode === "private") {
      const button = document.createElement("button");
      button.type = "button";
      button.textContent = "بدء المحادثة";

      button.addEventListener("click", () => createPrivateChat(user.username));

      item.append(info, button);
    } else {
      const checkbox = document.createElement("input");
      checkbox.type = "checkbox";
      checkbox.checked = selectedUsers.has(user.username);
      checkbox.style.width = "18px";
      checkbox.style.height = "18px";

      checkbox.addEventListener("change", () => {
        if (checkbox.checked) {
          selectedUsers.add(user.username);
        } else {
          selectedUsers.delete(user.username);
        }

        document.querySelector("#createSelectedBtn").textContent =
          `إنشاء المجموعة (${selectedUsers.size})`;
      });

      item.append(info, checkbox);
    }

    results.appendChild(item);
  });
}

// إرسال طلب صداقة من نتائج البحث؛ لا يبدأ التواصل قبل القبول.
async function createPrivateChat(username) {
  const status = document.querySelector("#modalStatus");
  status.textContent = "جارٍ إرسال طلب الصداقة...";
  try {
    const result = await apiRequest("/api/social/friends", {
      method: "POST", body: JSON.stringify({ action: "send", username })
    });
    status.textContent = result.autoAccepted
      ? "تم قبول طلب الصداقة المتبادل. يمكنك الآن المراسلة."
      : result.alreadyExists
        ? "يوجد طلب صداقة أو صداقة قائمة بالفعل. افتح قائمة الأصدقاء."
        : "تم إرسال طلب الصداقة بنجاح. انتظر قبول الطرف الآخر.";
    await refreshSocialBadges();
  } catch (error) { status.textContent = error.message; }
}

// إنشاء مجموعة
async function createGroup() {
  if (selectedUsers.size < 2) {
    document.querySelector("#modalStatus").textContent =
      "اختر عضوين على الأقل لإنشاء المجموعة.";
    return;
  }

  const title = document.querySelector("#groupTitleInput").value.trim();

  const button = document.querySelector("#createSelectedBtn");
  button.disabled = true;
  button.textContent = "جارٍ الإنشاء...";

  try {
    const result = await apiRequest("/api/chat/create", {
      method: "POST",
      body: JSON.stringify({
        type: "group",
        title,
        usernames: [...selectedUsers]
      })
    });

    closeChatModal();

    await loadConversations();
    await openConversation(result.conversation.id);

    chatNotice("تم إنشاء المجموعة بنجاح.");

  } catch (error) {
    document.querySelector("#modalStatus").textContent = error.message;

  } finally {
    button.disabled = false;
    button.textContent = `إنشاء المجموعة (${selectedUsers.size})`;
  }
}

// تحميل قائمة المحادثات
async function loadConversations() {
  try {
    const result = await apiRequest("/api/chat/conversations");

    conversations = result.conversations || [];

    renderConversations();

  } catch (error) {
    chatNotice(error.message, true);
  }
}

function getConversationName(conversation) {
  if (conversation.type === "group") {
    return conversation.title || "مجموعة جديدة";
  }

  const other = (conversation.participants || [])
    .find(person => person.id !== currentUser?.id);

  return other?.display_name || other?.username || "محادثة خاصة";
}

function renderConversations() {
  const filter = (chatSearch.value || "").trim().toLowerCase();

  conversationList.replaceChildren();

  const filtered = conversations.filter(conversation => {
    const name = getConversationName(conversation).toLowerCase();
    const usernames = (conversation.participants || [])
      .map(person => person.username || "")
      .join(" ")
      .toLowerCase();

    return name.includes(filter) || usernames.includes(filter);
  });

  if (!filtered.length) {
    const empty = document.createElement("div");
    empty.className = "empty-state";
    empty.textContent = filter
      ? "لا توجد نتائج."
      : "لا توجد محادثات حتى الآن";

    conversationList.appendChild(empty);
    return;
  }

  filtered.forEach(conversation => {
    const item = document.createElement("div");
    item.className = "conversation-item";

    if (currentConversation?.id === conversation.id) {
      item.classList.add("active");
    }

    const otherPerson = (conversation.participants || []).find(person => person.id !== currentUser?.id);
    const avatar = createAvatarElement(otherPerson, "conversation-avatar");
    const details = document.createElement("div");
    details.className = "conversation-details";
    const title = document.createElement("h3");
    title.textContent = getConversationName(conversation);

    const subtitle = document.createElement("p");

    const names = (conversation.participants || [])
      .filter(person => person.id !== currentUser?.id)
      .map(person => person.username ? `@${person.username}` : "")
      .filter(Boolean);

    subtitle.textContent = conversation.type === "group"
      ? `${names.length + 1} أعضاء`
      : names[0] || "محادثة خاصة";

    details.append(title, subtitle);
    item.append(avatar, details);

    item.addEventListener("click", () => {
      openConversation(conversation.id);
    });

    conversationList.appendChild(item);
  });
}

// فتح محادثة
async function openConversation(conversationId) {
  const conversation = conversations.find(item => item.id === conversationId);

  if (!conversation) return;

  clearAudioPreview();
  currentConversation = conversation;

  chatWelcome.classList.add("hidden");
  activeConversation.classList.remove("hidden");

  conversationTitle.textContent = getConversationName(conversation);

  const names = (conversation.participants || [])
    .filter(person => person.id !== currentUser?.id)
    .map(person => person.display_name || person.username)
    .filter(Boolean);

  conversationSubtitle.textContent = names.join("، ") || "محادثة Nasser Social";

  renderConversations();

  await loadMessages();

  // تحديث الرسائل لحظياً
  if (realtimeChannel) {
    await supabase.removeChannel(realtimeChannel);
    realtimeChannel = null;
  }

  realtimeChannel = supabase
    .channel(`messages-${conversationId}`)
    .on(
      "postgres_changes",
      {
        event: "*",
        schema: "public",
        table: "messages",
        filter: `conversation_id=eq.${conversationId}`
      },
      () => {
        if (currentConversation?.id === conversationId) {
          loadMessages();
        }
      }
    )
    .subscribe();
}

// تحميل الرسائل
async function loadMessages() {
  if (!currentConversation) return;

  const conversationId = currentConversation.id;

  try {
    const result = await apiRequest(
      `/api/chat/messages?conversationId=${encodeURIComponent(conversationId)}`
    );

    if (currentConversation?.id !== conversationId) return;

    renderMessages(result.messages || []);

  } catch (error) {
    chatNotice(error.message, true);
  }
}

function parseMediaMessage(content) {
  if (typeof content !== "string") return null;
  const match = content.match(/^\[\[NS_MEDIA_V1:(IMAGE|AUDIO):([^\]]+)\]\]$/);
  return match ? { type: match[1].toLowerCase(), path: match[2] } : null;
}

async function renderMessages(messages) {
  messagesList.replaceChildren();
  if (!messages.length) {
    const empty = document.createElement("div"); empty.className = "empty-state";
    empty.textContent = "ابدأ المحادثة بإرسال أول رسالة."; messagesList.appendChild(empty); return;
  }
  for (const msg of messages) {
    const bubble = document.createElement("div");
    bubble.className = "message-bubble " + (msg.sender_id === currentUser?.id ? "mine" : "theirs");
    if (msg.deleted_for_everyone_at) bubble.classList.add("deleted");
    if (msg.reply) {
      const reply = document.createElement("div"); reply.className = "message-reply";
      const replyMedia = parseMediaMessage(msg.reply.content);
      reply.textContent = `رد على: ${msg.reply.deleted_for_everyone_at ? "رسالة محذوفة" : replyMedia?.type === "image" ? "صورة" : replyMedia?.type === "audio" ? "رسالة صوتية" : (msg.reply.content || "رسالة")}`;
      bubble.appendChild(reply);
    }
    const media = !msg.deleted_for_everyone_at ? parseMediaMessage(msg.content) : null;
    if (media) {
      const { data: signed, error } = await supabase.storage.from("nasser-chat-media").createSignedUrl(media.path, 3600);
      if (!error && signed?.signedUrl) {
        if (media.type === "image") {
          const image = document.createElement("img"); image.className = "chat-image";
          image.src = signed.signedUrl; image.alt = "صورة مرسلة"; image.loading = "lazy";
          image.addEventListener("click", () => window.open(signed.signedUrl, "_blank", "noopener"));
          bubble.appendChild(image);
        } else {
          const audio = document.createElement("audio"); audio.className = "chat-audio";
          audio.controls = true; audio.preload = "metadata"; audio.src = signed.signedUrl;
          bubble.appendChild(audio);
        }
      } else {
        const unavailable = document.createElement("div"); unavailable.className = "media-unavailable";
        unavailable.textContent = "تعذر تحميل المرفق. حدّث المحادثة."; bubble.appendChild(unavailable);
      }
    } else {
      const content = document.createElement("div"); content.textContent = msg.content; bubble.appendChild(content);
    }
    const time = document.createElement("small"); time.className = "message-time";
    time.textContent = new Date(msg.created_at).toLocaleString("ar-DZ", {hour:"2-digit",minute:"2-digit",day:"2-digit",month:"2-digit"});
    bubble.appendChild(time);
    if (!msg.deleted_for_everyone_at) {
      const actions = document.createElement("div"); actions.className = "message-actions";
      const replyBtn = document.createElement("button"); replyBtn.type="button"; replyBtn.textContent="رد";
      replyBtn.addEventListener("click", () => setReplyTarget(msg)); actions.appendChild(replyBtn);
      const mine = msg.sender_id === currentUser?.id;
      const deleteMine = document.createElement("button"); deleteMine.type="button"; deleteMine.textContent="حذف لديّ";
      deleteMine.addEventListener("click", () => deleteMessage(msg.id,"delete_mine")); actions.appendChild(deleteMine);
      if (mine) { const all=document.createElement("button"); all.type="button"; all.textContent="حذف لدى الجميع"; all.addEventListener("click",()=>deleteMessage(msg.id,"delete_everyone")); actions.appendChild(all); }
      bubble.appendChild(actions);
    }
    messagesList.appendChild(bubble);
  }
  messagesList.scrollTop = messagesList.scrollHeight;
}

function setReplyTarget(msg) {
  replyTarget = msg;
  const preview = document.querySelector("#replyPreview");
  const media = parseMediaMessage(msg.content);
  document.querySelector("#replyPreviewText").textContent = `الرد على: ${media?.type === "image" ? "صورة" : media?.type === "audio" ? "رسالة صوتية" : msg.content.slice(0,100)}`;
  preview.classList.remove("hidden"); messageInput.focus();
}
function clearReplyTarget() {
  replyTarget = null; document.querySelector("#replyPreview")?.classList.add("hidden");
}
async function deleteMessage(messageId, action) {
  const question = action === "delete_everyone" ? "هل تريد حذف الرسالة لدى الجميع؟ لا يمكن التراجع." : "حذف الرسالة من حسابك فقط؟";
  if (!confirm(question)) return;
  try {
    await apiRequest("/api/chat/messages", {method:"PATCH",body:JSON.stringify({conversationId:currentConversation.id,messageId,action})});
    await loadMessages();
  } catch (error) { chatNotice(error.message,true); }
}

// إرسال رسالة مع معرّف فريد يمنع التكرار عند النقر مرتين أو إعادة الطلب.
messageForm.addEventListener("submit", async event => {
  event.preventDefault();
  if (!currentConversation || sendingMessage) return;
  const content = messageInput.value.trim(); if (!content) return;
  sendingMessage = true; sendMessageBtn.disabled = true;
  const clientMessageId = crypto.randomUUID();
  try {
    await apiRequest("/api/chat/messages", {method:"POST",body:JSON.stringify({conversationId:currentConversation.id,content,clientMessageId,replyToMessageId:replyTarget?.id||null})});
    messageInput.value = ""; clearReplyTarget(); await loadMessages();
  } catch (error) { chatNotice(error.message,true); }
  finally { sendingMessage = false; sendMessageBtn.disabled = false; messageInput.focus(); }
});

async function uploadChatFile(file, kind) {
  if (!currentConversation || mediaBusy) return;
  const max = kind === "image" ? 50 * 1024 * 1024 : 20 * 1024 * 1024;
  if (file.size > max) throw new Error(kind === "image" ? "حجم الصورة يتجاوز 50 MB." : "حجم الرسالة الصوتية يتجاوز 20 MB.");
  if (kind === "image" && !["image/jpeg","image/png","image/webp","image/gif"].includes(file.type)) throw new Error("اختر صورة JPG أو PNG أو WEBP أو GIF.");
  if (kind === "audio" && !file.type.startsWith("audio/")) throw new Error("صيغة التسجيل الصوتي غير مدعومة.");
  mediaBusy = true;
  attachImageBtn.disabled = true; recordAudioBtn.disabled = true; sendMessageBtn.disabled = true;
  uploadStatus.classList.remove("hidden"); uploadStatus.textContent = "جارٍ تجهيز الرفع...";
  try {
    const session = await getSession();
    const token = session?.access_token;
    if (!token) throw new Error("انتهت جلسة الدخول. سجّل الدخول مجدداً.");
    const baseMime = (file.type || (kind === "audio" ? "audio/webm" : "image/jpeg")).split(";")[0].trim();
    const ext = (baseMime.split("/")[1] || (kind === "audio" ? "webm" : "jpg")).replace("jpeg","jpg");
    const path = `${currentConversation.id}/${currentUser.id}/${crypto.randomUUID()}.${ext}`;
    await uploadStorageObject("nasser-chat-media", path, file, token, baseMime);
    uploadStatus.textContent = "تم رفع الملف، جارٍ إرسال الرسالة...";
    const marker = `[[NS_MEDIA_V1:${kind.toUpperCase()}:${path}]]`;
    await apiRequest("/api/chat/messages", { method:"POST", body:JSON.stringify({ conversationId:currentConversation.id, content:marker, clientMessageId:crypto.randomUUID(), replyToMessageId:replyTarget?.id||null }) });
    clearReplyTarget(); await loadMessages();
    uploadStatus.textContent = kind === "image" ? "تم إرسال الصورة." : "تم إرسال الرسالة الصوتية.";
  } finally {
    mediaBusy = false; attachImageBtn.disabled = false; recordAudioBtn.disabled = false; sendMessageBtn.disabled = false;
    setTimeout(() => uploadStatus.classList.add("hidden"), 3500);
  }
}

attachImageBtn?.addEventListener("click", () => imageFileInput.click());
imageFileInput?.addEventListener("change", async () => {
  const file = imageFileInput.files?.[0]; if (!file) return;
  try { await uploadChatFile(file, "image"); } catch (e) { chatNotice(e.message || "فشل رفع الصورة.", true); uploadStatus.classList.add("hidden"); }
  finally { imageFileInput.value = ""; }
});

recordAudioBtn?.addEventListener("click", async () => {
  try {
    if (mediaRecorder?.state === "recording") { mediaRecorder.stop(); recordAudioBtn.textContent = "🎙 جارٍ الإرسال"; return; }
    if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) throw new Error("تسجيل الصوت غير مدعوم في هذا المتصفح. افتح الموقع عبر HTTPS.");
    mediaStream = await navigator.mediaDevices.getUserMedia({ audio: true });
    const preferred = ["audio/webm;codecs=opus","audio/ogg;codecs=opus","audio/mp4"].find(t => MediaRecorder.isTypeSupported(t));
    mediaRecorder = new MediaRecorder(mediaStream, preferred ? { mimeType: preferred } : undefined);
    audioChunks = [];
    mediaRecorder.ondataavailable = e => { if (e.data?.size) audioChunks.push(e.data); };
    mediaRecorder.onstop = () => {
      const blob = new Blob(audioChunks, { type: mediaRecorder.mimeType || "audio/webm" });
      mediaStream?.getTracks().forEach(t => t.stop()); mediaStream = null;
      recordAudioBtn.textContent = "🎙 صوت";
      if (!blob.size) { chatNotice("التسجيل فارغ.", true); return; }
      clearAudioPreview();
      pendingAudioBlob = blob;
      pendingAudioUrl = URL.createObjectURL(blob);
      audioPreviewPlayer.src = pendingAudioUrl;
      audioPreview.classList.remove("hidden");
      uploadStatus.classList.add("hidden");
    };
    mediaRecorder.start(); recordAudioBtn.textContent = "إيقاف التسجيل";
    uploadStatus.classList.remove("hidden"); uploadStatus.textContent = "جارٍ التسجيل... اضغط إيقاف التسجيل عند الانتهاء.";
  } catch (e) { mediaStream?.getTracks().forEach(t => t.stop()); mediaStream = null; chatNotice(e.message || "تعذر تشغيل الميكروفون.", true); }
});

function clearAudioPreview() {
  if (pendingAudioUrl) URL.revokeObjectURL(pendingAudioUrl);
  pendingAudioUrl = null;
  pendingAudioBlob = null;
  if (audioPreviewPlayer) { audioPreviewPlayer.pause(); audioPreviewPlayer.removeAttribute("src"); audioPreviewPlayer.load(); }
  audioPreview?.classList.add("hidden");
  if (sendAudioPreviewBtn) { sendAudioPreviewBtn.disabled = false; sendAudioPreviewBtn.textContent = "إرسال الصوت"; }
}

sendAudioPreviewBtn?.addEventListener("click", async () => {
  if (!pendingAudioBlob || !currentConversation) return;
  sendAudioPreviewBtn.disabled = true;
  sendAudioPreviewBtn.textContent = "جارٍ الإرسال...";
  try { await uploadChatFile(pendingAudioBlob, "audio"); clearAudioPreview(); }
  catch (e) { chatNotice(e.message || "فشل إرسال الصوت.", true); sendAudioPreviewBtn.disabled = false; sendAudioPreviewBtn.textContent = "إعادة المحاولة"; }
});
cancelAudioPreviewBtn?.addEventListener("click", clearAudioPreview);

document.querySelector("#cancelReplyBtn")?.addEventListener("click", clearReplyTarget);

// نوافذ الأصدقاء والطلبات والحظر والملف الشخصي
function ensureSocialModal() {
  if (document.querySelector("#socialModal")) return;
  const modal=document.createElement("div"); modal.id="socialModal"; modal.className="social-modal hidden";
  modal.innerHTML=`<section class="social-modal-card"><h2 id="socialModalTitle">إدارة الحساب</h2><div id="socialModalBody"></div><button type="button" class="modal-close" id="socialModalClose">إغلاق</button></section>`;
  modal.addEventListener("click",e=>{if(e.target===modal) modal.classList.add("hidden")});
  modal.querySelector("#socialModalClose").addEventListener("click",()=>modal.classList.add("hidden"));
  document.body.appendChild(modal);
}
function showSocialModal(title) { ensureSocialModal(); document.querySelector("#socialModalTitle").textContent=title; const m=document.querySelector("#socialModal"); m.classList.remove("hidden"); return document.querySelector("#socialModalBody"); }
function createAvatarElement(user, className = "profile-avatar") {
  if (user?.avatar_url) {
    const img = document.createElement("img"); img.className = className; img.src = user.avatar_url; img.alt = "الصورة الشخصية"; img.loading = "lazy";
    img.onerror = () => { const fallback = document.createElement("span"); fallback.className = className + " avatar-fallback"; fallback.textContent = (user?.display_name || user?.username || "N").slice(0,1).toUpperCase(); img.replaceWith(fallback); };
    return img;
  }
  const fallback = document.createElement("span"); fallback.className = className + " avatar-fallback"; fallback.textContent = (user?.display_name || user?.username || "N").slice(0,1).toUpperCase(); return fallback;
}
function socialRow(user, buttons=[]) {
  const row=document.createElement("div"); row.className="social-row";
  const profileLine=document.createElement("div"); profileLine.className="profile-line"; profileLine.appendChild(createAvatarElement(user));
  const meta=document.createElement("div"); meta.className="meta";
  const strong=document.createElement("strong"); strong.textContent=user?.display_name||user?.username||"عضو";
  const small=document.createElement("small"); small.textContent=user?.username?`@${user.username}`:""; meta.append(strong,small);
  const actions=document.createElement("div"); actions.className="actions"; buttons.forEach(b=>{const x=document.createElement("button");x.type="button";x.textContent=b.label;x.addEventListener("click",b.onClick);actions.appendChild(x)});
  profileLine.appendChild(meta); row.append(profileLine,actions); return row;
}
async function openFriends() {
  const body=showSocialModal("الأصدقاء"); body.textContent="جارٍ التحميل...";
  try { const r=await apiRequest("/api/social/friends"); body.replaceChildren(); const friends=(r.requests||[]).filter(x=>x.status==="accepted");
    if(!friends.length){body.textContent="لا توجد صداقات مقبولة بعد.";return;}
    friends.forEach(x=>body.appendChild(socialRow(x.user,[{label:"مراسلة",onClick:async()=>{try{const c=await apiRequest("/api/chat/create",{method:"POST",body:JSON.stringify({type:"private",username:x.user.username})});document.querySelector("#socialModal").classList.add("hidden");await loadConversations();await openConversation(c.conversation.id);}catch(e){alert(e.message)}}},{label:"حظر",onClick:async()=>{if(confirm("حظر هذا العضو؟")){await apiRequest("/api/social/blocks",{method:"POST",body:JSON.stringify({action:"block",username:x.user.username})});openFriends();}}}])));
  } catch(e){body.textContent=e.message;}
}
async function openRequests() {
  const body=showSocialModal("طلبات الصداقة"); body.textContent="جارٍ التحميل...";
  try {const r=await apiRequest("/api/social/friends");body.replaceChildren();
    const incoming=(r.requests||[]).filter(x=>x.status==="pending"&&x.receiver_id===currentUser.id);
    const outgoing=(r.requests||[]).filter(x=>x.status==="pending"&&x.sender_id===currentUser.id);
    const h1=document.createElement("h3");h1.textContent="الواردة";body.appendChild(h1);
    if(!incoming.length){const p=document.createElement("p");p.textContent="لا توجد طلبات واردة.";body.appendChild(p)}
    incoming.forEach(x=>body.appendChild(socialRow(x.user,[{label:"قبول",onClick:async()=>{await apiRequest("/api/social/friends",{method:"POST",body:JSON.stringify({action:"respond",requestId:x.id,status:"accepted"})});openRequests();refreshSocialBadges();}},{label:"رفض",onClick:async()=>{await apiRequest("/api/social/friends",{method:"POST",body:JSON.stringify({action:"respond",requestId:x.id,status:"rejected"})});openRequests();}}])));
    const h2=document.createElement("h3");h2.textContent="الصادرة";body.appendChild(h2);
    outgoing.forEach(x=>body.appendChild(socialRow(x.user,[{label:"إلغاء الطلب",onClick:async()=>{await apiRequest("/api/social/friends",{method:"POST",body:JSON.stringify({action:"cancel",requestId:x.id})});openRequests();}}])));
  }catch(e){body.textContent=e.message;}
}
async function openBlocked() {
  const body=showSocialModal("المحظورون");body.textContent="جارٍ التحميل...";
  try{const r=await apiRequest("/api/social/blocks");body.replaceChildren();if(!r.blocks.length){body.textContent="قائمة الحظر فارغة.";return;}
    r.blocks.forEach(x=>body.appendChild(socialRow(x.user,[{label:"فك الحظر",onClick:async()=>{await apiRequest("/api/social/blocks",{method:"POST",body:JSON.stringify({action:"unblock",blockedId:x.blocked_id})});openBlocked();}}])));
  }catch(e){body.textContent=e.message;}
}
async function openProfile() {
  const body=showSocialModal("ملفي الشخصي"); body.replaceChildren();
  const {data,error}=await supabase.from("profiles").select("username,display_name,avatar_url").eq("id",currentUser.id).single();
  if (error) { body.textContent = "تعذر تحميل بيانات الملف الشخصي."; return; }
  const preview = document.createElement("img"); preview.className = "profile-preview-avatar"; preview.alt = "معاينة الصورة الشخصية";
  if (data?.avatar_url) preview.src = data.avatar_url; else preview.style.display = "none";
  const name=document.createElement("input");name.value=data?.display_name||"";name.placeholder="الاسم الظاهر";
  const file=document.createElement("input");file.type="file";file.accept="image/png,image/jpeg,image/webp,image/gif";
  const save=document.createElement("button");save.type="button";save.textContent="حفظ التغييرات";
  const note=document.createElement("p");note.textContent=`اسم المستخدم: @${data?.username||""}`;
  file.addEventListener("change",()=>{const f=file.files?.[0];if(!f)return;if(f.size>5*1024*1024){alert("صورة الملف الشخصي يجب ألا تتجاوز 5 MB.");file.value="";return;}preview.src=URL.createObjectURL(f);preview.style.display="block";});
  save.addEventListener("click",async()=>{save.disabled=true;try{let avatarUrl=data?.avatar_url||null;const f=file.files[0];if(f){if(f.size>5*1024*1024)throw new Error("صورة الملف الشخصي يجب ألا تتجاوز 5 MB.");if(!["image/jpeg","image/png","image/webp","image/gif"].includes(f.type))throw new Error("اختر صورة JPG أو PNG أو WEBP أو GIF.");const ext=f.type.split("/")[1].replace("jpeg","jpg");const path=`${currentUser.id}/avatar-${crypto.randomUUID()}.${ext}`;const session=await getSession();await uploadStorageObject("nasser-avatars",path,f,session.access_token,f.type);const {data:u}=supabase.storage.from("nasser-avatars").getPublicUrl(path);avatarUrl=`${u.publicUrl}?v=${Date.now()}`;}
      const result=await apiRequest("/api/social/profile",{method:"PATCH",body:JSON.stringify({displayName:name.value,avatarUrl})});
      const updated=result.profile;
      conversations.forEach(c=>{c.participants=(c.participants||[]).map(x=>x.id===currentUser.id?{...x,...updated}:x)});renderConversations();
      alert("تم تحديث الملف الشخصي. ستظهر الصورة الآن في قوائم الأعضاء والمحادثات.");document.querySelector("#socialModal").classList.add("hidden");
    }catch(e){alert(e.message)}finally{save.disabled=false}});
  body.append(preview,note,name,file,save);
}

async function refreshSocialBadges(){
  try{const r=await apiRequest("/api/social/friends");const n=(r.requests||[]).filter(x=>x.status==="pending"&&x.receiver_id===currentUser.id).length;document.querySelector("#requestsBtn").textContent=n?`طلبات الصداقة (${n})`:"طلبات الصداقة";}catch{}
}

document.querySelector("#friendsBtn")?.addEventListener("click",openFriends);
document.querySelector("#requestsBtn")?.addEventListener("click",openRequests);
document.querySelector("#blockedBtn")?.addEventListener("click",openBlocked);
document.querySelector("#profileBtn")?.addEventListener("click",openProfile);
document.querySelector("#hideConversationBtn")?.addEventListener("click",async()=>{if(!currentConversation||!confirm("إخفاء هذه المحادثة من حسابك فقط؟"))return;try{await apiRequest("/api/chat/conversations",{method:"PATCH",body:JSON.stringify({conversationId:currentConversation.id})});if(realtimeChannel){await supabase.removeChannel(realtimeChannel);realtimeChannel=null;}currentConversation=null;activeConversation.classList.add("hidden");chatWelcome.classList.remove("hidden");await loadConversations();}catch(e){chatNotice(e.message,true)}});
document.querySelector("#blockConversationBtn")?.addEventListener("click",async()=>{if(!currentConversation||currentConversation.type!=="private")return;const other=currentConversation.participants.find(p=>p.id!==currentUser.id);if(!other||!confirm(`حظر @${other.username}؟`))return;try{await apiRequest("/api/social/blocks",{method:"POST",body:JSON.stringify({action:"block",username:other.username})});chatNotice("تم حظر العضو.");await loadConversations();}catch(e){chatNotice(e.message,true)}});
document.querySelector("#reportConversationBtn")?.addEventListener("click",async()=>{
  if(!currentConversation||currentConversation.type!=="private")return;
  const other=currentConversation.participants.find(p=>p.id!==currentUser.id);
  if(!other)return;
  const labels={"1":"harassment","2":"spam","3":"impersonation","4":"inappropriate_media","5":"threats","6":"other"};
  const choice=prompt("سبب الإبلاغ:\n1- مضايقة أو تحرش\n2- رسائل مزعجة أو احتيال\n3- انتحال شخصية\n4- وسائط غير لائقة\n5- تهديدات\n6- سبب آخر\n\nاكتب رقم السبب (1 إلى 6):");
  if(!choice)return;
  const reason=labels[choice.trim()];
  if(!reason){chatNotice("اختيار غير صحيح.",true);return;}
  const details=prompt("اشرح المشكلة باختصار (اختياري):")||"";
  try{const r=await apiRequest("/api/moderation/report",{method:"POST",body:JSON.stringify({reportedUserId:other.id,reason,details})});chatNotice(r.message||"تم إرسال البلاغ.");}
  catch(e){chatNotice(e.message||"تعذر إرسال البلاغ.",true)}
});

// البحث داخل قائمة المحادثات
chatSearch.addEventListener("input", renderConversations);

// زر محادثة جديدة
newChatBtn.addEventListener("click", openChatModal);

// بدء الموقع
createChatModal();
showLogin();
restoreSession();
