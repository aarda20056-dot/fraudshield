import { createRouter, createWebHistory } from 'vue-router'
import { useAuthStore } from '@/stores/auth.js'

const routes = [
  {
    path: '/',
    name: 'landing',
    // bare: tanıtım sayfası uygulama çubuğu ve kapsayıcı olmadan, tam genişlikte çizilir
    meta: { guestOnly: true, bare: true },
    component: () => import('@/views/LandingView.vue'),
  },
  {
    path: '/login',
    name: 'login',
    meta: { guestOnly: true },
    component: () => import('@/views/LoginView.vue'),
  },
  {
    path: '/register',
    name: 'register',
    meta: { guestOnly: true },
    component: () => import('@/views/RegisterView.vue'),
  },
  {
    path: '/analyze',
    name: 'analyze',
    meta: { requiresAuth: true },
    component: () => import('@/views/AnalyzeView.vue'),
  },
  {
    path: '/history',
    name: 'history',
    meta: { requiresAuth: true },
    component: () => import('@/views/HistoryView.vue'),
  },
  {
    path: '/history/:id',
    name: 'history-detail',
    meta: { requiresAuth: true },
    component: () => import('@/views/HistoryDetailView.vue'),
  },
  {
    path: '/family',
    name: 'family',
    meta: { requiresAuth: true },
    component: () => import('@/views/FamilyView.vue'),
  },
  {
    path: '/family/invites/:token',
    name: 'family-invite',
    meta: { requiresAuth: true },
    component: () => import('@/views/FamilyInviteView.vue'),
  },
  {
    path: '/complaints',
    name: 'complaints',
    meta: { requiresAuth: true },
    component: () => import('@/views/ComplaintsView.vue'),
  },
  {
    path: '/complaints/:id',
    name: 'complaint-detail',
    meta: { requiresAuth: true },
    component: () => import('@/views/ComplaintDetailView.vue'),
  },
  {
    path: '/notifications',
    name: 'notifications',
    meta: { requiresAuth: true },
    component: () => import('@/views/NotificationsView.vue'),
  },
  {
    path: '/education',
    name: 'education',
    meta: { requiresAuth: true },
    component: () => import('@/views/EducationListView.vue'),
  },
  {
    path: '/education/:slug',
    name: 'education-detail',
    meta: { requiresAuth: true },
    component: () => import('@/views/EducationDetailView.vue'),
  },
  {
    path: '/settings',
    name: 'settings',
    meta: { requiresAuth: true },
    component: () => import('@/views/SettingsView.vue'),
  },
  {
    path: '/admin/stats',
    name: 'admin-stats',
    meta: { requiresAuth: true, roles: ['admin'] },
    component: () => import('@/views/AdminStatsView.vue'),
  },
  {
    path: '/admin/feedback',
    name: 'admin-feedback',
    meta: { requiresAuth: true, roles: ['admin'] },
    component: () => import('@/views/AdminFeedbackView.vue'),
  },
  {
    path: '/admin/settings',
    name: 'admin-settings',
    meta: { requiresAuth: true, roles: ['admin'] },
    component: () => import('@/views/AdminSettingsView.vue'),
  },
  {
    path: '/403',
    name: 'forbidden',
    meta: { requiresAuth: true },
    component: () => import('@/views/ForbiddenView.vue'),
  },
  {
    path: '/:pathMatch(.*)*',
    name: 'not-found',
    component: () => import('@/views/NotFoundView.vue'),
  },
]

const router = createRouter({
  history: createWebHistory(import.meta.env.BASE_URL),
  routes,
})

router.beforeEach(async (to) => {
  const authStore = useAuthStore()
  await authStore.hydrate()

  if (to.meta.guestOnly && authStore.isAuthenticated) {
    return '/analyze'
  }

  if (to.meta.requiresAuth && !authStore.isAuthenticated) {
    return {
      path: '/login',
      query: { redirect: to.fullPath },
    }
  }

  if (to.meta.roles && !to.meta.roles.includes(authStore.user?.role)) {
    return '/403'
  }

  return true
})

export default router
