<template>
  <div class="page-container">
    <div class="toolbar">
      <el-button type="primary" :icon="Plus" @click="openCreateDialog()">导入账单</el-button>
    </div>

    <el-table :data="tableData" v-loading="loading" border stripe style="width:100%" row-key="id"
      @expand-change="handleExpandChange">
      <el-table-column type="expand">
        <template #default="{ row }">
          <div class="detail-expand" v-loading="row._detailsLoading">
            <div v-if="row._details && row._details.length">
              <div class="detail-actions">
                <el-button type="warning" size="small" :loading="row._matching" @click="handleMatch(row)">智能匹配</el-button>
              </div>
              <el-table :data="row._details" border size="small" style="width:100%">
                <el-table-column prop="accountId" label="账户ID" min-width="160">
                  <template #default="{ row: dr }">{{ dr.tiktokAccountId || dr.accountId }}</template>
                </el-table-column>
                <el-table-column prop="billAmount" label="账单金额" align="right" min-width="110">
                  <template #default="{ row: dr }">{{ formatMoney(dr.billAmount) }}</template>
                </el-table-column>
                <el-table-column prop="systemAmount" label="系统消耗" align="right" min-width="110">
                  <template #default="{ row: dr }">{{ formatMoney(dr.systemAmount) }}</template>
                </el-table-column>
                <el-table-column label="差异" align="right" min-width="100">
                  <template #default="{ row: dr }">
                    <span :class="getDiffClass(dr)">{{ formatMoney((dr.billAmount || 0) - (dr.systemAmount || 0)) }}</span>
                  </template>
                </el-table-column>
                <el-table-column prop="status" label="状态" align="center" min-width="90">
                  <template #default="{ row: dr }">
                    <el-tag :type="detailStatusType(dr.status)" size="small">{{ detailStatusLabel(dr.status) }}</el-tag>
                  </template>
                </el-table-column>
                <el-table-column label="操作" width="90">
                  <template #default="{ row: dr }">
                    <el-button v-if="dr.status === 'matched'" link type="success" size="small" @click="confirmDetail(dr, row)">确认</el-button>
                  </template>
                </el-table-column>
              </el-table>
            </div>
            <el-empty v-else-if="!row._detailsLoading" description="暂无明细" />
          </div>
        </template>
      </el-table-column>
      <el-table-column prop="agent_name" label="一代名称" min-width="130" />
      <el-table-column prop="bill_period" label="账单周期" min-width="140" />
      <el-table-column prop="total_amount" label="总金额" align="right" min-width="120">
        <template #default="{ row }">{{ formatMoney(row.total_amount) }}</template>
      </el-table-column>
      <el-table-column prop="matched_amount" label="已匹配金额" align="right" min-width="120">
        <template #default="{ row }">{{ formatMoney(row.matched_amount) }}</template>
      </el-table-column>
      <el-table-column label="差异" align="right" min-width="110">
        <template #default="{ row }">
          <span :class="(row.total_amount || 0) - (row.matched_amount || 0) !== 0 ? 'diff-warn' : 'diff-ok'">
            {{ formatMoney((row.total_amount || 0) - (row.matched_amount || 0)) }}
          </span>
        </template>
      </el-table-column>
      <el-table-column prop="reconcile_status" label="状态" align="center" min-width="100">
        <template #default="{ row }">
          <el-tag :type="billStatusType(row.reconcile_status)" size="small">{{ billStatusLabel(row.reconcile_status) }}</el-tag>
        </template>
      </el-table-column>
    </el-table>
    <el-empty v-if="!loading && tableData.length === 0" description="暂无账单" style="margin:40px 0" />
    <el-pagination v-if="total > pageSize" class="pagination" background layout="total, prev, pager, next"
      :total="total" :page-size="pageSize" v-model:current-page="currentPage" @current-change="loadData" />

    <!-- 导入账单对话框 -->
    <el-dialog v-model="createDialogVisible" title="导入账单" width="480px" @close="resetForm">
      <el-form ref="formRef" :model="form" :rules="rules" label-width="90px">
        <el-form-item label="选择一代" prop="agentId">
          <el-select v-model="form.agentId" placeholder="请选择一代" filterable style="width:100%">
            <el-option v-for="a in agents" :key="a.id" :label="a.name" :value="a.id" />
          </el-select>
        </el-form-item>
        <el-form-item label="账单周期" prop="billPeriod">
          <el-date-picker v-model="form.billPeriod" type="month" value-format="YYYY-MM" style="width:100%" placeholder="选择月份" />
        </el-form-item>
        <el-form-item label="总金额" prop="totalAmount">
          <el-input-number v-model="form.totalAmount" :min="0" :precision="2" :step="1000" style="width:100%" />
        </el-form-item>
        <el-form-item label="备注">
          <el-input v-model="form.remark" type="textarea" :rows="2" />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="createDialogVisible = false">取消</el-button>
        <el-button type="primary" :loading="submitting" @click="handleCreate">导入</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script setup>
import { ref, reactive, onMounted } from 'vue'
import { ElMessage } from 'element-plus'
import { Plus } from '@element-plus/icons-vue'
import { reconciliationApi, agentApi } from '@/api/index.js'

const loading = ref(false)
const submitting = ref(false)
const allData = ref([])
const tableData = ref([])
const agents = ref([])
const total = ref(0)
const pageSize = ref(20)
const currentPage = ref(1)
const createDialogVisible = ref(false)
const formRef = ref(null)

const form = reactive({ agentId: null, billPeriod: '', totalAmount: null, remark: '' })
const rules = {
  agentId: [{ required: true, message: '请选择一代', trigger: 'change' }],
  billPeriod: [{ required: true, message: '请选择账单周期', trigger: 'change' }],
  totalAmount: [{ required: true, message: '请输入总金额', trigger: 'blur' }],
}

const formatMoney = (val) => {
  if (val == null) return '0.00'
  return Number(val).toLocaleString('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
}

const billStatusType = (s) => ({ pending: 'warning', matched: 'success', confirmed: 'info', unmatched: 'danger' }[s] || 'info')
const billStatusLabel = (s) => ({ pending: '待对账', matched: '已匹配', confirmed: '已确认', unmatched: '有差异' }[s] || s || '-')
const detailStatusType = (s) => ({ pending: 'info', matched: 'warning', confirmed: 'success' }[s] || 'info')
const detailStatusLabel = (s) => ({ pending: '待匹配', matched: '已匹配待确认', confirmed: '已确认' }[s] || s || '-')

const getDiffClass = (dr) => {
  const diff = (dr.billAmount || 0) - (dr.systemAmount || 0)
  return diff === 0 ? 'diff-ok' : 'diff-warn'
}

const loadData = async () => {
  loading.value = true
  try {
    const [billsRes, agentsRes] = await Promise.allSettled([reconciliationApi.listBills(), agentApi.list()])
    if (billsRes.status === 'fulfilled') {
      const data = Array.isArray(billsRes.value) ? billsRes.value : (billsRes.value?.data || billsRes.value?.list || [])
      allData.value = data
      total.value = data.length
      tableData.value = data.slice(0, pageSize.value)
    }
    if (agentsRes.status === 'fulfilled') agents.value = Array.isArray(agentsRes.value) ? agentsRes.value : (agentsRes.value?.data || agentsRes.value?.list || [])
  } finally {
    loading.value = false
  }
}

const handleExpandChange = async (row, expanded) => {
  if (!expanded) return
  if (row._details) return
  row._detailsLoading = true
  try {
    const res = await reconciliationApi.getBillDetails(row.id)
    const raw = Array.isArray(res) ? res : (res.details || res.data || res.list || [])
    row._details = raw.map(d => ({
      ...d,
      billAmount: d.amount,
      systemAmount: d.valid_consume,
      status: d.matched_consumption_id ? (d.reconcile_status || 'matched') : 'pending'
    }))
  } finally {
    row._detailsLoading = false
  }
}

const handleMatch = async (row) => {
  row._matching = true
  try {
    await reconciliationApi.matchBill(row.id, {})
    ElMessage.success('智能匹配完成')
    row._details = null
    handleExpandChange(row, true)
    loadData()
  } finally {
    row._matching = false
  }
}

const confirmDetail = async (detail, billRow) => {
  await reconciliationApi.confirmDetail(detail.id, {})
  ElMessage.success('已确认')
  billRow._details = null
  handleExpandChange(billRow, true)
}

const openCreateDialog = () => {
  Object.assign(form, { agentId: null, billPeriod: '', totalAmount: null, remark: '' })
  createDialogVisible.value = true
}

const resetForm = () => formRef.value?.resetFields()

const handleCreate = async () => {
  const valid = await formRef.value?.validate().catch(() => false)
  if (!valid) return
  submitting.value = true
  try {
    await reconciliationApi.createBill({ agent_id: form.agentId, bill_period: form.billPeriod, details: form.totalAmount ? [{ amount: form.totalAmount }] : [] })
    ElMessage.success('账单导入成功')
    createDialogVisible.value = false
    loadData()
  } finally {
    submitting.value = false
  }
}

onMounted(loadData)
</script>

<style scoped>
.page-container { padding: 0; }
.toolbar { display: flex; gap: 12px; margin-bottom: 16px; align-items: center; }
.pagination { margin-top: 16px; justify-content: flex-end; }
.detail-expand { padding: 12px 24px 12px 40px; background: #f9fafb; }
.detail-actions { margin-bottom: 10px; }
.diff-ok { color: #52c41a; }
.diff-warn { color: #fa8c16; font-weight: 600; }
</style>
