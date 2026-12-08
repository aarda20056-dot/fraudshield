import { createRouter, createWebHistory } from 'vue-router'

const routes = [
  {
    path: '/',
    redirect: '/analyze',
  },
  {
    path: '/login',
    name: 'login',
    component: () => import('@/views/LoginView.vue'),
  },
  {
    path: '/register',
    name: 'register',
    component: () => import('@/views/RegisterView.vue'),
  },
  {
    path: '/analyze',
    name: 'analyze',
    component: () => import('@/views/AnalyzeView.vue'),
  },
  {
    path: '/history',
    name: 'history',
    component: () => import('@/views/HistoryView.vue'),
  },
  {
    path: '/history/:id',
    name: 'history-detail',
    component: () => import('@/views/HistoryDetailView.vue'),
  },
  {
    path: '/family',
    name: 'family',
    component: () => import('@/views/FamilyView.vue'),
  },
  {
    path: '/family/invites/:token',
    name: 'family-invite',
    component: () => import('@/views/FamilyInviteView.vue'),
  },
  {
    path: '/complaints',
    name: 'complaints',
    component: () => import('@/views/ComplaintsView.vue'),
  },
  {
    path: '/complaints/:id',
    name: 'complaint-detail',
    component: () => import('@/views/ComplaintDetailView.vue'),
  },
  {
    path: '/notifications',
    name: 'notifications',
    component: () => import('@/views/NotificationsView.vue'),
  },
  {
    path: '/education',
    name: 'education',
    component: () => import('@/views/EducationListView.vue'),
  },
  {
    path: '/education/:slug',
    name: 'education-detail',
    component: () => import('@/views/EducationDetailView.vue'),
  },
  {
    path: '/settings',
    name: 'settings',
    component: () => import('@/views/SettingsView.vue'),
  },
  {
    path: '/admin/stats',
    name: 'admin-stats',
    component: () => import('@/views/AdminStatsView.vue'),
  },
  {
    path: '/admin/feedback',
    name: 'admin-feedback',
    component: () => import('@/views/AdminFeedbackView.vue'),
  },
  {
    path: '/admin/settings',
    name: 'admin-settings',
    component: () => import('@/views/AdminSettingsView.vue'),
  },
  {
    path: '/403',
    name: 'forbidden',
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

export default router
