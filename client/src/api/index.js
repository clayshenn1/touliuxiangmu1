import axios from 'axios'
import { ElMessage } from 'element-plus'

const request = axios.create({
  baseURL: '/api',
  timeout: 10000,
  headers: {
    'Content-Type': 'application/json'
  }
})

// 请求拦截器
request.interceptors.request.use(
  config => config,
  error => Promise.reject(error)
)

// 响应拦截器 - 统一错误处理
request.interceptors.response.use(
  response => response.data,
  error => {
    const message = error.response?.data?.message || error.message || '请求失败'
    ElMessage.error(message)
    return Promise.reject(error)
  }
)

export const agentApi = {
  list: (params) => request.get('/agents', { params }),
  create: (data) => request.post('/agents', data),
  update: (id, data) => request.put(`/agents/${id}`, data),
  delete: (id) => request.delete(`/agents/${id}`),
}

export const customerApi = {
  list: (params) => request.get('/customers', { params }),
  create: (data) => request.post('/customers', data),
  update: (id, data) => request.put(`/customers/${id}`, data),
  delete: (id) => request.delete(`/customers/${id}`),
  getAccounts: (id) => request.get(`/customers/${id}/accounts`),
}

export const accountApi = {
  list: (params) => request.get('/accounts', { params }),
  create: (data) => request.post('/accounts', data),
  update: (id, data) => request.put(`/accounts/${id}`, data),
  getCreditChanges: (id) => request.get(`/accounts/${id}/credit-changes`),
  seal: (id, data) => request.put(`/accounts/${id}/seal`, data),
}

export const creditApi = {
  list: (params) => request.get('/credits', { params }),
  create: (data) => request.post('/credits', data),
  approve: (id) => request.put(`/credits/${id}/approve`),
  reject: (id, data) => request.put(`/credits/${id}/reject`, data),
}

export const paymentApi = {
  list: (params) => request.get('/payments', { params }),
  create: (data) => request.post('/payments', data),
  claim: (id, data) => request.put(`/payments/${id}/claim`, data),
}

export const consumptionApi = {
  list: (params) => request.get('/consumptions', { params }),
  create: (data) => request.post('/consumptions', data),
  batchCreate: (data) => request.post('/consumptions/batch', data),
}

export const reconciliationApi = {
  listBills: (params) => request.get('/reconciliation/bills', { params }),
  createBill: (data) => request.post('/reconciliation/bills', data),
  getBillDetails: (id) => request.get(`/reconciliation/bills/${id}/details`),
  matchBill: (id, data) => request.post(`/reconciliation/bills/${id}/match`, data),
  confirmDetail: (id, data) => request.put(`/reconciliation/details/${id}/confirm`, data),
}

export const rebateApi = {
  list: (params) => request.get('/rebates', { params }),
  estimate: (data) => request.post('/rebates/estimate', data),
  settle: (data) => request.post('/rebates/settle', data),
}

export const accountingApi = {
  list: (params) => request.get('/accounting/entries', { params }),
  generate: (data) => request.post('/accounting/generate', data),
  summary: (params) => request.get('/accounting/summary', { params }),
}

export const dashboardApi = {
  overview: () => request.get('/dashboard/overview'),
  customerStats: () => request.get('/dashboard/customer-stats'),
  agentStats: () => request.get('/dashboard/agent-stats'),
  financeStats: () => request.get('/dashboard/finance-stats'),
}

export default request
