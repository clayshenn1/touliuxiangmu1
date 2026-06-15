<template>
  <div class="page-container">
    <div class="toolbar">
      <el-button type="primary" :icon="Calendar" @click="openEstimateDialog()">月度预估</el-button>
      <el-button type="success" :icon="Coin" @click="openSettleDialog()">季度结算</el-button>
      <el-select v-model="filterType" placeholder="筛选类型" clearable style="width:180px" @change="applyFilter">
        <el-option label="一代返点" value="agent_rebate" />
        <el-option label="客户返点" value="customer_rebate" />
      </el-select>
    </div>

    <el-table :data="tableData" v-loading="loading" border stripe style="width:100%">
      <el-table-column prop="rebate_type" label="类型" align="center" min-width="110">
        <template #default="{ row }">
          <el-tag :type="row.rebate_type === 'customer_rebate' ? 'success' : ''" size="small">
            {{ row.rebate_type === 'agent_monthly' ? '一代月度' : row.rebate_type === 'agent_quarterly' ? '一代季度' : row.rebate_type === 'agent_rebate' ? '一代返点' : row.rebate_type === 'customer_rebate' ? '客户返点' : row.rebate_type }}
          </el-tag>
        </template>
      </el-table-column>
      <el-table-column prop="relatedName" label="关联对象" min-width="140" show-overflow-tooltip>
        <template #default="{ row }">
          {{ row.agent_name || (row.customer_name ? row.customer_name + (row.tiktok_account_id ? '/' + row.tiktok_account_id : '') : '-') }}
        </template>
      </el-table-column>
      <el-table-column prop="amount" label="金额" align="right" min-width="120">
        <template #default="{ row }">{{ formatMoney(row.amount) }}</template>
      </el-table-column>
      <el-table-column prop="related_consume" label="关联消耗" align="right" min-width="120">
        <template #default="{ row }">{{ formatMoney(row.related_consume) }}</template>
      </el-table-column>
      <el-table-column prop="period" label="期间" min-width="120" />
      <el-table-column prop="invoice_status" label="发票状态" align="center" min-width="100">
        <template #default="{ row }">
          <el-tag :type="row.invoice_status === 'invoiced' ? 'success' : 'warning'" size="small">
            {{ row.invoice_status === 'invoiced' ? '已开票' : '未开票' }}
          </el-tag>
        </template>
      </el-table-column>
      <el-table-column prop="settlement_status" label="结算状态" align="center" min-width="100">
        <template #default="{ row }">
          <el-tag :type="row.settlement_status === 'settled' ? 'success' : row.settlement_status === 'estimated' ? 'warning' : 'info'" size="small">
            {{ settleLabel(row.settlement_status) }}
          </el-tag>
        </template>
      </el-table-column>
      <el-table-column prop="created_at" label="创建时间" min-width="160" show-overflow-tooltip />
    </el-table>
    <el-empty v-if="!loading && tableData.length === 0" description="暂无数据" style="margin:40px 0" />
    <el-pagination v-if="total > pageSize" class="pagination" background layout="total, prev, pager, next"
      :total="total" :page-size="pageSize" v-model:current-page="currentPage" @current-change="applyFilter" />

    <!-- 月度预估对话框 -->
    <el-dialog v-model="estimateDialogVisible" title="月度返点预估" width="400px">
      <el-form label-width="90px">
        <el-form-item label="选择月份">
          <el-date-picker v-model="estimateMonth" type="month" value-format="YYYY-MM" style="width:100%" placeholder="选择月份" />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="estimateDialogVisible = false">取消</el-button>
        <el-button type="primary" :loading="submitting" @click="handleEstimate">一键预估</el-button>
      </template>
    </el-dialog>

    <!-- 季度结算对话框 -->
    <el-dialog v-model="settleDialogVisible" title="季度返点结算" width="400px">
      <el-form label-width="90px">
        <el-form-item label="选择季度">
          <el-select v-model="settleQuarter" style="width:100%" placeholder="请选择">
            <el-option v-for="q in quarterOptions" :key="q.value" :label="q.label" :value="q.value" />
          </el-select>
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="settleDialogVisible = false">取消</el-button>
        <el-button type="success" :loading="submitting" @click="handleSettle">一键结算</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script setup>
import { ref, onMounted } from 'vue'
import { ElMessage } from 'element-plus'
import { Calendar, Coin } from '@element-plus/icons-vue'
import { rebateApi } from '@/api/index.js'

const loading = ref(false)
const submitting = ref(false)
const allData = ref([])
const tableData = ref([])
const filterType = ref('')
const total = ref(0)
const pageSize = ref(20)
const currentPage = ref(1)
const estimateDialogVisible = ref(false)
const settleDialogVisible = ref(false)
const estimateMonth = ref('')
const settleQuarter = ref('')

const now = new Date()
const currentYear = now.getFullYear()
const quarterOptions = [
  { label: `${currentYear}年Q1 (1-3月)`, value: `${currentYear}-Q1` },
  { label: `${currentYear}年Q2 (4-6月)`, value: `${currentYear}-Q2` },
  { label: `${currentYear}年Q3 (7-9月)`, value: `${currentYear}-Q3` },
  { label: `${currentYear}年Q4 (10-12月)`, value: `${currentYear}-Q4` },
  { label: `${currentYear - 1}年Q4 (10-12月)`, value: `${currentYear - 1}-Q4` },
]

const formatMoney = (val) => {
  if (val == null) return '0.00'
  return Number(val).toLocaleString('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
}

const settleLabel = (s) => ({ estimated: '预估', settled: '已结算', pending: '待结算' }[s] || (s || '-'))

const loadData = async () => {
  loading.value = true
  try {
    const res = await rebateApi.list()
    allData.value = Array.isArray(res) ? res : (res.data || res.list || [])
    applyFilter()
  } finally {
    loading.value = false
  }
}

const applyFilter = () => {
  const t = filterType.value
  const filtered = t ? allData.value.filter(r => r.rebate_type === t) : allData.value
  total.value = filtered.length
  const s = (currentPage.value - 1) * pageSize.value
  tableData.value = filtered.slice(s, s + pageSize.value)
}

const openEstimateDialog = () => {
  estimateMonth.value = ''
  estimateDialogVisible.value = true
}

const openSettleDialog = () => {
  settleQuarter.value = ''
  settleDialogVisible.value = true
}

const handleEstimate = async () => {
  if (!estimateMonth.value) return ElMessage.warning('请选择月份')
  submitting.value = true
  try {
    await rebateApi.estimate({ period: estimateMonth.value })
    ElMessage.success('预估生成成功')
    estimateDialogVisible.value = false
    loadData()
  } finally {
    submitting.value = false
  }
}

const handleSettle = async () => {
  if (!settleQuarter.value) return ElMessage.warning('请选择季度')
  submitting.value = true
  try {
    await rebateApi.settle({ period: settleQuarter.value })
    ElMessage.success('结算完成')
    settleDialogVisible.value = false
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
</style>
