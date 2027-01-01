import { initializeApp } from "https://www.gstatic.com/firebasejs/13.5.1/firebase-app.js";

import { getAuth } from "https://www.gstatic.com/firebasejs/13.5.1/firebase-auth.js";

import { getFirestore } from "https://www.gstatic.com/firebasejs/13.5.1/firebase-firestore.js";

import {
    getDatabase
} from "https://www.gstatic.com/firebasejs/13.5.1/firebase-database.js";

const firebaseConfig = {
  apiKey: "AIzaSyCZ8fwtod4w7WIABC2v84MZqMz3onyyB0Y",
  authDomain: "bondho-chat.firebaseapp.com",
  projectId: "bondho-chat",
  storageBucket: "bondho-chat.firebasestorage.app",
  messagingSenderId: "275038056001",
  appId: "1:275038056001:web:2edeee0cc18bc978e720c0",
  measurementId: "G-D5JVRNVS0Q"
};

const app = initializeApp(firebaseConfig);

export const auth = getAuth(app);

export const db = getFirestore(app);

export const rtdb = getDatabase(
    app,
    "https://bondho-chat-default-rtdb.asia-southeast1.firebasedatabase.app"
);