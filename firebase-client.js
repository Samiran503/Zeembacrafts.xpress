import { initializeApp, getApps, getApp } from 'https://www.gstatic.com/firebasejs/11.4.0/firebase-app.js';
import {
  getAuth,
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  signOut
} from 'https://www.gstatic.com/firebasejs/11.4.0/firebase-auth.js';
import {
  getFirestore,
  collection,
  doc,
  getDoc,
  getDocFromServer,
  getDocs,
  setDoc,
  updateDoc,
  deleteDoc,
  query,
  orderBy,
  limit,
  serverTimestamp
} from 'https://www.gstatic.com/firebasejs/11.4.0/firebase-firestore.js';

export const ADMIN_EMAIL = 'samiranhajong617@gmail.com';

export const OperationType = {
  CREATE: 'create',
  UPDATE: 'update',
  DELETE: 'delete',
  LIST: 'list',
  GET: 'get',
  WRITE: 'write'
};

let app;
let auth;
let db;
let googleProvider;
let initPromise = null;

export function handleFirestoreError(error, operationType, path) {
  const errInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth?.currentUser?.uid || null,
      email: auth?.currentUser?.email || null,
      emailVerified: auth?.currentUser?.emailVerified ?? null,
      isAnonymous: auth?.currentUser?.isAnonymous ?? null,
      tenantId: auth?.currentUser?.tenantId || null,
      providerInfo: (auth?.currentUser?.providerData || []).map((provider) => ({
        providerId: provider.providerId,
        email: provider.email
      }))
    },
    operationType,
    path
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

async function testConnection() {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}

export async function initFirebase() {
  if (initPromise) return initPromise;
  initPromise = (async () => {
    const resp = await fetch('/firebase-applet-config.json');
    if (!resp.ok) throw new Error('Failed to load firebase-applet-config.json');
    const firebaseConfig = await resp.json();
    app = getApps().length ? getApp() : initializeApp(firebaseConfig);
    db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
    auth = getAuth(app);
    googleProvider = new GoogleAuthProvider();
    if (typeof window !== 'undefined') {
      testConnection();
    }
    return { app, auth, db };
  })();
  return initPromise;
}

export async function subscribeAuth(callback) {
  await initFirebase();
  return onAuthStateChanged(auth, callback);
}

export async function signInWithGoogle() {
  await initFirebase();
  return signInWithPopup(auth, googleProvider);
}

export async function logOut() {
  await initFirebase();
  return signOut(auth);
}

export async function checkIsAdmin(user) {
  if (!user || !user.emailVerified) return false;
  if ((user.email || '').toLowerCase() === ADMIN_EMAIL) return true;
  await initFirebase();
  const path = `admins/${user.uid}`;
  try {
    const snap = await getDoc(doc(db, 'admins', user.uid));
    return snap.exists() && snap.data()?.role === 'admin';
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function loadStorefrontFromFirestore() {
  await initFirebase();
  let categories = [];
  let products = [];
  let settings = null;

  try {
    const catSnap = await getDocs(query(collection(db, 'categories'), orderBy('order', 'asc'), limit(50)));
    categories = catSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'categories');
  }

  try {
    const prodSnap = await getDocs(query(collection(db, 'products'), orderBy('pid', 'asc'), limit(100)));
    products = prodSnap.docs.map((d) => ({ docId: d.id, ...d.data(), id: d.data().pid }));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'products');
  }

  try {
    const setSnap = await getDoc(doc(db, 'settings', 'store'));
    if (setSnap.exists()) settings = setSnap.data();
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, 'settings/store');
  }

  return { categories, products, settings };
}

export async function saveCategory(docId, payload) {
  await initFirebase();
  const cleanId = docId.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 128);
  const path = `categories/${cleanId}`;
  const body = {
    n: String(payload.n || '').trim().slice(0, 60),
    d: String(payload.d || '').trim().slice(0, 240),
    img: String(payload.img || '').trim().slice(0, 500),
    order: Number(payload.order || 0),
    updatedAt: serverTimestamp()
  };
  try {
    await setDoc(doc(db, 'categories', cleanId), body);
    return cleanId;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function removeCategory(docId) {
  await initFirebase();
  const path = `categories/${docId}`;
  try {
    await deleteDoc(doc(db, 'categories', docId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function saveProduct(docId, payload) {
  await initFirebase();
  const cleanId = docId.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 128);
  const path = `products/${cleanId}`;
  const tags = Array.isArray(payload.t)
    ? payload.t.map((t) => String(t).trim().slice(0, 30)).filter(Boolean).slice(0, 5)
    : [];
  const body = {
    pid: Number(payload.pid || Date.now()),
    n: String(payload.n || '').trim().slice(0, 100),
    c: String(payload.c || '').trim().slice(0, 60),
    p: Math.max(0, Number(payload.p || 0)),
    m: Math.max(0, Number(payload.m || 0)),
    d: String(payload.d || '').trim().slice(0, 1000),
    t: tags,
    r: Math.min(5, Math.max(0, Number(payload.r || 5))),
    rc: Math.max(0, Number(payload.rc || 0)),
    img: String(payload.img || '').trim().slice(0, 500),
    inStock: payload.inStock !== false,
    updatedAt: serverTimestamp()
  };
  try {
    await setDoc(doc(db, 'products', cleanId), body);
    return cleanId;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function removeProduct(docId) {
  await initFirebase();
  const path = `products/${docId}`;
  try {
    await deleteDoc(doc(db, 'products', docId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function saveStoreSettings(payload) {
  await initFirebase();
  const path = 'settings/store';
  const body = {
    sub: String(payload.sub || '').trim().slice(0, 200),
    heroTitle: String(payload.heroTitle || 'Little things crafted to hold your biggest memories.').trim().slice(0, 140),
    whatsapp: String(payload.whatsapp || '917896160761').replace(/\D/g, '').slice(0, 20),
    freeShipAt: Math.max(0, Number(payload.freeShipAt ?? 499)),
    shipFee: Math.max(0, Number(payload.shipFee ?? 49)),
    instagramUrl: String(payload.instagramUrl || 'https://www.instagram.com/zeemba01').trim().slice(0, 300),
    updatedAt: serverTimestamp()
  };
  try {
    await setDoc(doc(db, 'settings', 'store'), body);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function createOrderRecord(payload) {
  await initFirebase();
  const orderId = `ord_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  const orderCode = `ZMB-${Date.now().toString(36).toUpperCase().slice(-6)}`;
  const path = `orders/${orderId}`;
  const items = (Array.isArray(payload.items) ? payload.items : [])
    .map((s) => String(s).trim().slice(0, 300))
    .filter(Boolean)
    .slice(0, 30);

  const body = {
    orderCode,
    customerName: String(payload.customerName || '').trim().slice(0, 100),
    customerPhone: String(payload.customerPhone || '').trim().slice(0, 20),
    customerAddress: String(payload.customerAddress || '').trim().slice(0, 350),
    items,
    subtotal: Math.max(0, Number(payload.subtotal || 0)),
    shipping: Math.max(0, Number(payload.shipping || 0)),
    total: Math.max(0, Number(payload.total || 0)),
    status: 'Pending',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp()
  };

  try {
    await setDoc(doc(db, 'orders', orderId), body);
    return orderCode;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function fetchOrders() {
  await initFirebase();
  const path = 'orders';
  try {
    const snap = await getDocs(query(collection(db, 'orders'), orderBy('createdAt', 'desc'), limit(50)));
    return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function updateOrderStatus(orderId, status) {
  await initFirebase();
  const path = `orders/${orderId}`;
  try {
    await updateDoc(doc(db, 'orders', orderId), {
      status,
      updatedAt: serverTimestamp()
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function removeOrder(orderId) {
  await initFirebase();
  const path = `orders/${orderId}`;
  try {
    await deleteDoc(doc(db, 'orders', orderId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function seedInitialCatalogFromJson(jsonCatalog, defaults) {
  await initFirebase();
  const cats = Array.isArray(jsonCatalog.cats) ? jsonCatalog.cats : [];
  const prods = Array.isArray(jsonCatalog.products) ? jsonCatalog.products : [];

  for (let idx = 0; idx < cats.length; idx++) {
    const c = cats[idx];
    const id = `cat_${idx + 1}_${String(c.n || '').toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '')}`;
    await saveCategory(id, { n: c.n, d: c.d, img: c.img, order: idx + 1 });
  }

  for (let idx = 0; idx < prods.length; idx++) {
    const p = prods[idx];
    const id = `prod_${p.id || idx + 1}`;
    await saveProduct(id, {
      pid: p.id || idx + 1,
      n: p.n,
      c: p.c,
      p: p.p,
      m: p.m,
      d: p.d,
      t: p.t || [],
      r: p.r || 5,
      rc: p.rc || 0,
      img: p.img || '',
      inStock: p.inStock !== false
    });
  }

  await saveStoreSettings({
    sub: jsonCatalog.sub || defaults.sub,
    heroTitle: defaults.heroTitle,
    whatsapp: defaults.whatsapp,
    freeShipAt: defaults.freeShipAt,
    shipFee: defaults.shipFee,
    instagramUrl: defaults.instagramUrl
  });
}
