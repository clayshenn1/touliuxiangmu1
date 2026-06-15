import { createRouter, createWebHistory } from 'vue-router'

const routes = [
  {
    path: '/',
    name: 'Dashboard',
    component: () => import('../views/Dashboard.vue'),
    meta: { title: '数据看板' }
  },
  {
    path: '/agents',
    name: 'Agents',
    component: () => import('../views/agents/AgentList.vue'),
    meta: { title: '一代管理' }
  },
  {
    path: '/customers',
    name: 'Customers',
    component: () => import('../views/customers/CustomerList.vue'),
    meta: { title: '客户管理' }
  },
  {
    path: '/credits',
    name: 'Credits',
    component: () => import('../views/credits/CreditList.vue'),
    meta: { title: '授信管理' }
  },
  {
    path: '/payments',
    name: 'Payments',
    component: () => import('../views/payments/PaymentList.vue'),
    meta: { title: '认款充值' }
  },
  {
    path: '/consumptions',
    name: 'Consumptions',
    component: () => import('../views/consumptions/ConsumptionList.vue'),
    meta: { title: '消耗管理' }
  },
  {
    path: '/reconciliation',
    name: 'Reconciliation',
    component: () => import('../views/reconciliation/ReconciliationList.vue'),
    meta: { title: '对账管理' }
  },
  {
    path: '/rebates',
    name: 'Rebates',
    component: () => import('../views/rebates/RebateList.vue'),
    meta: { title: '返点管理' }
  },
  {
    path: '/accounting',
    name: 'Accounting',
    component: () => import('../views/accounting/AccountingList.vue'),
    meta: { title: '会计出数' }
  }
]

const router = createRouter({
  history: createWebHistory(),
  routes
})

export default router
