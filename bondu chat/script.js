import { auth, db, rtdb } from "./firebase.js";

import {
    createUserWithEmailAndPassword,
    signInWithEmailAndPassword,
    updateProfile,
    onAuthStateChanged,
    signOut
} from "https://www.gstatic.com/firebasejs/13.5.1/firebase-auth.js";

import {
    doc,
    setDoc,
    getDoc,
    updateDoc,
    collection,
    getDocs,
    addDoc,
    query,
    orderBy,
    onSnapshot,
    serverTimestamp,
    where
} from "https://www.gstatic.com/firebasejs/13.5.1/firebase-firestore.js";

import {
    ref,
    set,
    onValue,
    onDisconnect,
    serverTimestamp as rtdbServerTimestamp
} from "https://www.gstatic.com/firebasejs/13.5.1/firebase-database.js";


// Cloudinary Configuration

const CLOUDINARY_CLOUD_NAME = "bbl4ufsh";
const CLOUDINARY_UPLOAD_PRESET = "bondhu_chat_profile";

const MAX_PROFILE_PHOTO_SIZE = 5 * 1024 * 1024;

const ALLOWED_PROFILE_TYPES = [
    "image/jpeg",
    "image/png",
    "image/webp"
];


// HTML Elements

const signupSection = document.getElementById("signupSection");
const loginSection = document.getElementById("loginSection");
const dashboard = document.getElementById("dashboard");

const signupForm = document.getElementById("signupForm");
const loginForm = document.getElementById("loginForm");

const signupMessage = document.getElementById("signupMessage");
const loginMessage = document.getElementById("loginMessage");

const membersList = document.getElementById("membersList");
const recentChatsList = document.getElementById("recentChatsList");

const chatLayout = document.querySelector(".chat-layout");
const chatWelcome = document.getElementById("chatWelcome");
const activeChat = document.getElementById("activeChat");

const chatPersonName = document.getElementById("chatPersonName");
const chatAvatar = document.getElementById("chatAvatar");
const messagesList = document.getElementById("messagesList");

const chatForm = document.getElementById("chatForm");
const messageInput = document.getElementById("messageInput");


// Profile Photo Elements

const profilePhotoInput =
    document.getElementById("profilePhotoInput");

const profilePhotoPreview =
    document.getElementById("profilePhotoPreview");

const profileAvatarFallback =
    document.getElementById("profileAvatarFallback");

const uploadPhotoButton =
    document.getElementById("uploadPhotoButton");

const profilePhotoMessage =
    document.getElementById("profilePhotoMessage");


// Current User and Active Conversation

let currentUser = null;
let activeChatId = null;

let unsubscribeMessages = null;
let unsubscribeChats = null;
let unsubscribeConnection = null;

let memberStatusUnsubscribers = [];

let recentChatsRenderVersion = 0;

let selectedProfilePhoto = null;
let previewObjectURL = null;


// Show Profile Photo

function showProfilePhoto(url, name = "Bondhu") {

    const initial = (name || "B").charAt(0).toUpperCase();

    profileAvatarFallback.textContent = initial;

    if (url) {

        profilePhotoPreview.src = url;
        profilePhotoPreview.hidden = false;
        profileAvatarFallback.hidden = true;

    } else {

        profilePhotoPreview.removeAttribute("src");
        profilePhotoPreview.hidden = true;
        profileAvatarFallback.hidden = false;

    }

}


// Create Avatar

function createAvatar(element, name, photoURL = null) {

    const initial = (name || "B").charAt(0).toUpperCase();

    element.replaceChildren();

    if (!photoURL) {

        element.textContent = initial;
        return;

    }

    const image = document.createElement("img");

    image.src = photoURL;
    image.alt = name + " profile picture";
    image.loading = "lazy";
    image.referrerPolicy = "no-referrer";

    image.style.width = "100%";
    image.style.height = "100%";
    image.style.objectFit = "cover";
    image.style.borderRadius = "50%";

    image.addEventListener("error", function() {
        element.textContent = initial;
    });

    element.appendChild(image);

}


// Load Current User Profile

async function loadCurrentProfile() {

    if (!currentUser) return;

    try {

        const userRef = doc(db, "users", currentUser.uid);

        const userSnapshot = await getDoc(userRef);

        if (!currentUser) return;

        if (userSnapshot.exists()) {

            const userData = userSnapshot.data();

            const photoURL = userData.photoURL || null;

            showProfilePhoto(
                photoURL,
                userData.name || currentUser.displayName
            );

        } else {

            showProfilePhoto(null, currentUser.displayName);

        }

    } catch (error) {

        console.error("Profile Load Error:", error);

        showProfilePhoto(null, currentUser.displayName);

    }

}

// Show Signup Page

document.getElementById("showSignup").addEventListener("click", function(event) {

    event.preventDefault();

    signupSection.hidden = false;
    loginSection.hidden = true;

});


// Show Login Page

document.getElementById("showLogin").addEventListener("click", function(event) {

    event.preventDefault();

    signupSection.hidden = true;
    loginSection.hidden = false;

});


// Signup

signupForm.addEventListener("submit", async function(event) {

    event.preventDefault();

    const name = document.getElementById("signupName").value.trim();

    const email = document.getElementById("signupEmail").value.trim();

    const password = document.getElementById("signupPassword").value;

    if (!name || !email || !password) {

        signupMessage.textContent = "Please fill in all fields.";
        return;

    }

    try {

        signupMessage.textContent = "Creating account...";

        const userCredential = await createUserWithEmailAndPassword(
            auth,
            email,
            password
        );

        const user = userCredential.user;

        await updateProfile(user, {
            displayName: name
        });

        await setDoc(doc(db, "users", user.uid), {

            uid: user.uid,
            name: name,
            photoURL: null,
            createdAt: serverTimestamp()

        });

        signupMessage.textContent = "Account created successfully!";

        signupForm.reset();

    } catch (error) {

        console.error("Signup Error:", error);

        signupMessage.textContent = error.message;

    }

});


// Login

loginForm.addEventListener("submit", async function(event) {

    event.preventDefault();

    const email = document.getElementById("loginEmail").value.trim();

    const password = document.getElementById("loginPassword").value;

    if (!email || !password) {

        loginMessage.textContent = "Please enter email and password.";

        return;

    }

    try {

        loginMessage.textContent = "Logging in...";

        await signInWithEmailAndPassword(
            auth,
            email,
            password
        );

        loginMessage.textContent = "Login successful!";

        loginForm.reset();

    } catch (error) {

        console.error("Login Error:", error);

        loginMessage.textContent = error.message;

    }

});


// Start Online Status

function startOnlineStatus(uid) {

    if (unsubscribeConnection) {

        unsubscribeConnection();
        unsubscribeConnection = null;

    }

    const connectedRef = ref(rtdb, ".info/connected");

    const userStatusRef = ref(rtdb, "status/" + uid);

    unsubscribeConnection = onValue(
        connectedRef,

        async function(snapshot) {

            if (snapshot.val() !== true) return;

            try {

                await onDisconnect(userStatusRef).set({

                    state: "offline",
                    lastChanged: rtdbServerTimestamp()

                });

                await set(userStatusRef, {

                    state: "online",
                    lastChanged: rtdbServerTimestamp()

                });

            } catch (error) {

                console.error("Online Status Error:", error);

            }

        }
    );

}


// Load Members

async function loadMembers() {

    membersList.textContent = "Loading members...";

    memberStatusUnsubscribers.forEach(function(unsubscribe) {

        unsubscribe();

    });

    memberStatusUnsubscribers = [];

    try {

        const snapshot = await getDocs(collection(db, "users"));

        membersList.replaceChildren();

        if (snapshot.empty) {

            membersList.textContent = "No members found.";

            return;

        }

        snapshot.forEach(function(memberDoc) {

            const member = memberDoc.data();

            if (!member.uid || member.uid === currentUser.uid) {

                return;

            }


            // Member Card

            const card = document.createElement("div");

            card.className = "member-card";


            // Avatar

            const avatar = document.createElement("div");

            avatar.className = "avatar";

            createAvatar(
                avatar,
                member.name || "Member",
                member.photoURL || null
            );


            // Member Information

            const info = document.createElement("div");

            info.className = "member-info";

            const name = document.createElement("h3");

            name.textContent = member.name || "Unknown Member";


            // Online Status

            const status = document.createElement("p");

            status.textContent = "Checking status...";


            const memberStatusRef = ref(
                rtdb,
                "status/" + member.uid
            );

            const unsubscribeStatus = onValue(
                memberStatusRef,

                function(statusSnapshot) {

                    const statusData = statusSnapshot.val();

                    const isOnline = statusData?.state === "online";

                    status.textContent = isOnline ? "Online" : "Offline";

                    status.classList.toggle("online", isOnline);

                    status.classList.toggle("offline", !isOnline);

                }
            );

            memberStatusUnsubscribers.push(unsubscribeStatus);


            info.append(name, status);


            // Chat Button

            const chatButton = document.createElement("button");

            chatButton.type = "button";

            chatButton.className = "chat-open-btn";

            chatButton.textContent = "Chat";

            chatButton.addEventListener("click", function() {

                openPrivateChat(
                    member.uid,
                    member.name || "Member",
                    member.photoURL || null
                );

            });


            card.append(avatar, info, chatButton);

            membersList.appendChild(card);

        });


        if (!membersList.children.length) {

            membersList.textContent = "No other members yet.";

        }

    } catch (error) {

        console.error("Members Error:", error);

        membersList.textContent = "Could not load members.";

    }

}

// Load Recent Chats

function loadRecentChats() {

    if (unsubscribeChats) {

        unsubscribeChats();
        unsubscribeChats = null;

    }

    const renderVersion = ++recentChatsRenderVersion;

    const chatsQuery = query(
        collection(db, "chats"),
        where("participants", "array-contains", currentUser.uid)
    );

    unsubscribeChats = onSnapshot(

        chatsQuery,

        async function(snapshot) {

            if (!currentUser || renderVersion !== recentChatsRenderVersion) {
                return;
            }

            const chatItems = snapshot.docs.map(function(chatDoc) {

                return {
                    id: chatDoc.id,
                    data: chatDoc.data()
                };

            });

            // Sort by Latest Message

            chatItems.sort(function(a, b) {

                const timeA = a.data.lastMessageAt?.toMillis?.() || 0;

                const timeB = b.data.lastMessageAt?.toMillis?.() || 0;

                return timeB - timeA;

            });

            recentChatsList.replaceChildren();

            if (chatItems.length === 0) {

                const emptyMessage = document.createElement("p");

                emptyMessage.className = "empty-chat-list";

                emptyMessage.textContent = "No recent conversations yet.";

                recentChatsList.appendChild(emptyMessage);

                return;

            }

            for (const chatItem of chatItems) {

                if (!currentUser || renderVersion !== recentChatsRenderVersion) {
                    return;
                }

                const chatData = chatItem.data;

                const otherUserId = chatData.participants.find(
                    uid => uid !== currentUser.uid
                );

                if (!otherUserId) continue;

                try {

                    const userSnapshot = await getDoc(
                        doc(db, "users", otherUserId)
                    );

                    if (!currentUser || renderVersion !== recentChatsRenderVersion) {
                        return;
                    }

                    if (!userSnapshot.exists()) continue;

                    const otherUser = userSnapshot.data();


                    // Recent Chat Item

                    const item = document.createElement("div");

                    item.className = "recent-chat-item";

                    item.setAttribute("role", "button");

                    item.tabIndex = 0;


                    // Avatar

                    const avatar = document.createElement("div");

                    avatar.className = "recent-chat-avatar";

                    createAvatar(
                        avatar,
                        otherUser.name || "Member",
                        otherUser.photoURL || null
                    );


                    // Chat Information

                    const info = document.createElement("div");

                    info.className = "recent-chat-info";


                    const name = document.createElement("h4");

                    name.className = "recent-chat-name";

                    name.textContent = otherUser.name || "Member";


                    const lastMessage = document.createElement("p");

                    lastMessage.className = "recent-chat-last-message";

                    lastMessage.textContent =
                        chatData.lastMessage || "Start a conversation";


                    info.append(name, lastMessage);


                    // Last Message Time

                    const time = document.createElement("span");

                    time.className = "recent-chat-time";

                    if (chatData.lastMessageAt?.toDate) {

                        time.textContent = chatData.lastMessageAt
                            .toDate()
                            .toLocaleTimeString([], {
                                hour: "2-digit",
                                minute: "2-digit"
                            });

                    }


                    // Open Chat

                    function openChat() {

                        openPrivateChat(
                            otherUserId,
                            otherUser.name || "Member",
                            otherUser.photoURL || null
                        );

                    }

                    item.addEventListener("click", openChat);

                    item.addEventListener("keydown", function(event) {

                        if (event.key === "Enter" || event.key === " ") {

                            event.preventDefault();

                            openChat();

                        }

                    });


                    item.append(avatar, info, time);

                    recentChatsList.appendChild(item);

                } catch (error) {

                    console.error("Recent Chat User Error:", error);

                }

            }

        },

        function(error) {

            console.error("Recent Chats Error:", error);

            recentChatsList.textContent = "Could not load recent chats.";

        }

    );

}


// Profile Photo Selection

profilePhotoInput.addEventListener("change", function() {

    const file = profilePhotoInput.files[0];

    if (previewObjectURL) {

        URL.revokeObjectURL(previewObjectURL);

        previewObjectURL = null;

    }

    selectedProfilePhoto = null;

    uploadPhotoButton.disabled = true;

    if (!file) return;


    // Check File Type

    if (!ALLOWED_PROFILE_TYPES.includes(file.type)) {

        profilePhotoMessage.textContent =
            "Only JPG, PNG and WEBP images are allowed.";

        profilePhotoInput.value = "";

        return;

    }


    // Check File Size

    if (file.size > MAX_PROFILE_PHOTO_SIZE) {

        profilePhotoMessage.textContent =
            "Image size must be less than 5 MB.";

        profilePhotoInput.value = "";

        return;

    }


    selectedProfilePhoto = file;

    previewObjectURL = URL.createObjectURL(file);

    profilePhotoPreview.src = previewObjectURL;

    profilePhotoPreview.hidden = false;

    profileAvatarFallback.hidden = true;

    profilePhotoMessage.textContent = "Photo selected.";

    uploadPhotoButton.disabled = false;

});


// Upload Profile Photo

uploadPhotoButton.addEventListener("click", async function() {

    if (!currentUser || !selectedProfilePhoto) return;

    const file = selectedProfilePhoto;

    try {

        uploadPhotoButton.disabled = true;

        profilePhotoMessage.textContent = "Uploading photo...";


        const formData = new FormData();

        formData.append("file", file);

        formData.append("upload_preset", CLOUDINARY_UPLOAD_PRESET);


        const response = await fetch(

            `https://api.cloudinary.com/v1_1/${CLOUDINARY_CLOUD_NAME}/image/upload`,

            {
                method: "POST",
                body: formData
            }

        );


        const result = await response.json();

        if (!response.ok) {

            throw new Error(
                result.error?.message || "Photo upload failed."
            );

        }


        if (!currentUser) return;

        const photoURL = result.secure_url;


        // Update Firebase Authentication

        await updateProfile(currentUser, {
            photoURL: photoURL
        });


        // Update Firestore User Profile

        await updateDoc(
            doc(db, "users", currentUser.uid),
            {
                photoURL: photoURL
            }
        );


        showProfilePhoto(
            photoURL,
            currentUser.displayName
        );


        selectedProfilePhoto = null;

        profilePhotoInput.value = "";


        if (previewObjectURL) {

            URL.revokeObjectURL(previewObjectURL);

            previewObjectURL = null;

        }


        profilePhotoMessage.textContent =
            "Profile photo updated successfully!";


    } catch (error) {

        console.error("Photo Upload Error:", error);

        profilePhotoMessage.textContent =
            error.message || "Could not upload photo.";

    } finally {

        uploadPhotoButton.disabled = !selectedProfilePhoto;

    }

});


// Open Private Chat

async function openPrivateChat(
    otherUserId,
    otherUserName,
    otherUserPhotoURL = null
) {

    if (!currentUser || otherUserId === currentUser.uid) {
        return;
    }


    // Stop Previous Message Listener

    if (unsubscribeMessages) {

        unsubscribeMessages();

        unsubscribeMessages = null;

    }


    // Create Chat ID

    const participants = [
        currentUser.uid,
        otherUserId
    ].sort();

    const chatId = participants.join("_");

    activeChatId = chatId;


    // Show Chat Window

    chatLayout.classList.add("chat-open");

    chatWelcome.hidden = true;

    activeChat.hidden = false;

    chatPersonName.textContent = otherUserName;

    createAvatar(
        chatAvatar,
        otherUserName,
        otherUserPhotoURL
    );

    messagesList.replaceChildren();


    try {

        const chatRef = doc(db, "chats", chatId);

        const chatSnapshot = await getDoc(chatRef);


        // Create Chat If It Does Not Exist

        if (!chatSnapshot.exists()) {

            await setDoc(chatRef, {

                participants: participants,

                createdAt: serverTimestamp()

            });

        }


        if (!currentUser || activeChatId !== chatId) {
            return;
        }


        // Messages Query

        const messagesQuery = query(

            collection(db, "chats", chatId, "messages"),

            orderBy("createdAt", "asc")

        );


        // Listen For Messages

        unsubscribeMessages = onSnapshot(

            messagesQuery,

            function(snapshot) {

                if (!currentUser || activeChatId !== chatId) {
                    return;
                }

                messagesList.replaceChildren();


                snapshot.forEach(function(messageDoc) {

                    const message = messageDoc.data();

                    const isMine =
                        message.senderId === currentUser.uid;


                    // Message Row

                    const messageRow =
                        document.createElement("div");

                    messageRow.className = "message-row";

                    if (isMine) {

                        messageRow.classList.add("mine");

                    }


                    // Message Bubble

                    const messageBubble =
                        document.createElement("div");

                    messageBubble.className = "message-bubble";

                    messageBubble.textContent = message.text || "";


                    // Message Time

                    const messageTime =
                        document.createElement("small");

                    messageTime.className = "message-time";


                    let timeText = "";

                    if (message.createdAt?.toDate) {

                        timeText = message.createdAt
                            .toDate()
                            .toLocaleTimeString([], {

                                hour: "2-digit",
                                minute: "2-digit"

                            });

                    }


                    if (isMine) {

                        messageTime.textContent =
                            timeText + " · " +
                            (message.seen === true ? "Seen ✓✓" : "Sent");

                    } else {

                        messageTime.textContent = timeText;

                    }


                    messageRow.append(
                        messageBubble,
                        messageTime
                    );

                    messagesList.appendChild(messageRow);


                    // Mark Received Message As Seen

                    if (!isMine && message.seen !== true) {

                        updateDoc(

                            doc(
                                db,
                                "chats",
                                chatId,
                                "messages",
                                messageDoc.id
                            ),

                            {
                                seen: true
                            }

                        ).catch(function(error) {

                            console.error("Mark Seen Error:", error);

                        });

                    }

                });


                // Scroll To Latest Message

                messagesList.scrollTop =
                    messagesList.scrollHeight;

            },


            function(error) {

                console.error("Messages Error:", error);

                messagesList.textContent =
                    "Could not load messages.";

            }

        );


    } catch (error) {

        console.error("Open Chat Error:", error);

        alert("Could not open chat. Please try again.");

    }

}

// Send Message

chatForm.addEventListener("submit", async function(event) {

    event.preventDefault();

    const text = messageInput.value.trim();

    if (!text || !currentUser || !activeChatId) {
        return;
    }

    if (text.length > 2000) {

        alert("Message cannot exceed 2000 characters.");

        return;

    }

    const chatId = activeChatId;

    const senderId = currentUser.uid;

    const sendButton = document.getElementById("sendButton");


    try {

        sendButton.disabled = true;

        messageInput.value = "";


        // Add Message To Firestore

        await addDoc(

            collection(db, "chats", chatId, "messages"),

            {

                senderId: senderId,

                text: text,

                createdAt: serverTimestamp(),

                seen: false

            }

        );


        // Update Recent Chat Information

        await updateDoc(

            doc(db, "chats", chatId),

            {

                lastMessage: text,

                lastMessageAt: serverTimestamp(),

                lastMessageSenderId: senderId

            }

        );


    } catch (error) {

        console.error("Send Message Error:", error);

        alert("Message could not be sent. Please try again.");

        if (activeChatId === chatId) {

            messageInput.value = text;

        }

    } finally {

        sendButton.disabled = false;

    }

});

// Back To Members

document.getElementById("backToMembers").addEventListener(
    "click",
    function() {

        if (unsubscribeMessages) {

            unsubscribeMessages();

            unsubscribeMessages = null;

        }

        activeChatId = null;

        chatLayout.classList.remove("chat-open");

        activeChat.hidden = true;

        chatWelcome.hidden = false;

    }
);


// Check Login Status

onAuthStateChanged(auth, async function(user) {

    currentUser = user;


    if (user) {

        signupSection.hidden = true;

        loginSection.hidden = true;

        dashboard.hidden = false;


        // Start Online Status

        startOnlineStatus(user.uid);


        // User Information

        document.getElementById("userName").textContent =
            "Welcome, " + (user.displayName || "Bondhu Chat User");

        document.getElementById("userEmail").textContent =
            user.email || "";


        chatLayout.classList.remove("chat-open");

        activeChat.hidden = true;

        chatWelcome.hidden = false;


        // Load Profile

        await loadCurrentProfile();


        if (currentUser?.uid === user.uid) {

            await loadMembers();

            loadRecentChats();

        }

    } else {


        // Stop Online Status

        if (unsubscribeConnection) {

            unsubscribeConnection();

            unsubscribeConnection = null;

        }


        // Stop Member Status Listeners

        memberStatusUnsubscribers.forEach(function(unsubscribe) {

            unsubscribe();

        });

        memberStatusUnsubscribers = [];


        // Stop Message Listener

        if (unsubscribeMessages) {

            unsubscribeMessages();

            unsubscribeMessages = null;

        }


        // Stop Recent Chats Listener

        if (unsubscribeChats) {

            unsubscribeChats();

            unsubscribeChats = null;

        }


        recentChatsRenderVersion++;

        activeChatId = null;


        // Show Signup Page

        dashboard.hidden = true;

        signupSection.hidden = false;

        loginSection.hidden = true;


        // Clear Dashboard

        selectedProfilePhoto = null;

        recentChatsList.replaceChildren();

        membersList.replaceChildren();

        messagesList.replaceChildren();


        if (previewObjectURL) {

            URL.revokeObjectURL(previewObjectURL);

            previewObjectURL = null;

        }

        profilePhotoInput.value = "";

        uploadPhotoButton.disabled = true;

    }

});


// Logout

document.getElementById("logoutButton").addEventListener(
    "click",
    async function() {

        try {

            // Set User Offline

            if (currentUser) {

                try {

                    await set(

                        ref(rtdb, "status/" + currentUser.uid),

                        {

                            state: "offline",

                            lastChanged: rtdbServerTimestamp()

                        }

                    );

                } catch (statusError) {

                    console.error("Offline Status Error:", statusError);

                }

            }


            // Sign Out

            await signOut(auth);

        } catch (error) {

            console.error("Logout Error:", error);

            alert("Logout failed. Please try again.");

        }

    }
);

