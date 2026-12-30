import { initializeApp } from "firebase/app";
import {
  getFirestore,
  collection,
  doc,
  setDoc,
  updateDoc,
  getDocs,
  query,
  orderBy,
  where,
  onSnapshot,
  writeBatch
} from "firebase/firestore";

const firebaseConfig = {
  apiKey: "AIzaSyAs7ShTa2St1RiyJRuYeAAXHQOjaJ5a030",
  authDomain: "kopi-cebanan-saja.firebaseapp.com",
  projectId: "kopi-cebanan-saja",
  storageBucket: "kopi-cebanan-saja.firebasestorage.app",
  messagingSenderId: "416889213795",
  appId: "1:416889213795:web:c5ed1005a43331db447956"
};

const app = initializeApp(firebaseConfig);
const db = getFirestore(app);
const ordersCollection = collection(db, "orders");

export async function createOrderInDb(order) {
  const payload = {
    ...order,
    created_at: order.created_at || new Date().toISOString()
  };
  await setDoc(doc(db, "orders", order.id), payload);
  return payload;
}

export function subscribeOrderStatus(orderId, onUpdate) {
  return onSnapshot(doc(db, "orders", orderId), snapshot => {
    if (snapshot.exists()) {
      onUpdate(snapshot.data());
    }
  });
}

export async function fetchAllOrders() {
  const q = query(ordersCollection, orderBy("created_at", "desc"));
  const snapshot = await getDocs(q);
  return snapshot.docs.map(item => item.data());
}

export function subscribeAllOrders(onOrders, onError) {
  const q = query(ordersCollection, orderBy("created_at", "desc"));
  return onSnapshot(
    q,
    snapshot => {
      onOrders(snapshot.docs.map(item => item.data()));
    },
    error => {
      if (onError) onError(error);
    }
  );
}

export async function updateOrderStatusInDb(orderId, status) {
  await updateDoc(doc(db, "orders", orderId), { status });
}

export async function deleteTodayOrdersInDb(startISO, endISO) {
  const q = query(
    ordersCollection,
    where("created_at", ">=", startISO),
    where("created_at", "<=", endISO)
  );
  const snapshot = await getDocs(q);
  if (snapshot.empty) return 0;

  const batch = writeBatch(db);
  snapshot.docs.forEach(item => batch.delete(item.ref));
  await batch.commit();
  return snapshot.size;
}
