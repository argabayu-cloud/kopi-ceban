import { createRouter, createWebHistory } from "vue-router";
import CustomerView from "../views/CustomerView.vue";
import AdminView from "../views/AdminView.vue";
import QrMejaView from "../views/QrMejaView.vue";

const routes = [
  { path: "/", name: "customer", component: CustomerView },
  { path: "/index.html", redirect: to => ({ path: "/", query: to.query, hash: to.hash }) },
  { path: "/admin", name: "admin", component: AdminView },
  { path: "/admin.html", redirect: "/admin" },
  { path: "/qr", name: "qr", component: QrMejaView },
  { path: "/qr-meja.html", redirect: "/qr" },
  { path: "/:pathMatch(.*)*", redirect: "/" }
];

const router = createRouter({
  history: createWebHistory(),
  routes,
  scrollBehavior(to) {
    if (to.hash) return { el: to.hash, behavior: "smooth" };
    return { top: 0 };
  }
});

export default router;
