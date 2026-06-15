<template>
  <div class="page-container">
    <!-- 月度汇总卡片 -->
    <el-row :gutter="14" class="summary-row" v-if="summary">
      <el-col :span="4">
        <el-card shadow="hover" class="sum-card">
          <div class="sum-label">预收总额</div>
          <div class="sum-value">{{ formatMoney(summary.prepay) }}</div>
        </el-card>
      </el-col>
      <el-col :span="4">
        <el-card shadow="hover" class="sum-card">
          <div class="sum-label">收入总额</div>
          <div class="sum-value green">{{ formatMoney(summary.revenue) }}</div>
        </el-card>
      </el-col>
      <el-col :span="4">
        <el-card shadow="hover" class="sum-card">
          <div class="sum-label">成本总额</div>
          <div class="sum-value red">{{ formatMoney(summary.cost) }}</div>
        </el-card>
      </el-col>
      <el-col :span="4">
        <el-card shadow="hover" class="sum-card">
          <div class="sum-label">返点收入</div>
          <div class="sum-value blue">{{ formatMoney(summary.rebate) }}</div>
        </el-card>
      </el-col>
      <el-col :span="4">
        <el-card shadow="hover" class="sum-card">
          <div class="sum-label">封户损益</div>
          <div class="sum-value purple">{{ formatMoney(summary.seal) }}</div>
        </el-card>
      </el-col>
      <el-col :span="4">
        <el-card shadow="hover" class="sum-card">
          <div class="sum-label">分录条数</div>
          <div class="sum-value">{{ entryTotal }}</div>
        </el-card>
      </el-col>
    </el-row>

    <!-- 筛选 + 操作栏 -->
    <div class="toolbar">
      <el-button type="primary" @click="openGenerateDialog()">一键生成分录</el-button>
      <el-select v-model="filterType" placeholder="类型筛选" clearable filterable style="width:180px" @change="applyFilter">
        <el-option v-for="t in entryTypes" :key="t.value" :label="t.label" :value="t.value" />
      </el-select>
      <el-date-picker v-model="filterDateRange" type="daterange" value-format="YYYY-MM-DD"
        range-separator="至" start-placeholder="开始日期" end-placeholder="结束日期" style="width:260px"
        @change="loadEntries" />
      <el-date-picker v-model="summaryMonth" type="month" value-format="YYYY-MM" placeholder="查询月度汇总"
        style="width:170px" @change="loadSummary" />
    </div>

    <!-- 分录表格 -->
    <el-table :data="tableData" v-loading="loading" border stripe style="width:100%">
      <el-table-column prop="entry_date" label="日期" min-width="120" />
      <el-table-column prop="entry_type" label="类型" align="center" min-width="130">
        <template #default="{ row }">
          <el-tag :type="entryTypeColor(row.entry_type)" size="small">{{ entryTypeLabel(row.entry_type) }}</el-tag>
        </template>
      </el-table-column>
      <el-table-column prop="description" label="描述" min-width="200" show-overflow-tooltip />
      <el-table-column prop="debit_account" label="借方科目" min-width="150" show-overflow-tooltip />
      <el-table-column prop="debit_amount" label="借方金额" align="right" min-width="120">
        <template #default="{ row }">{{ formatMoney(row.debit_amount) }}</template>
      </el-table-column>
      <el-table-column prop="credit_account" label="贷方科目" min-width="150" show-overflow-tooltip />
      <el-table-column prop="credit_amount" label="贷方金额" align="right" min-width="120">
        <template #default="{ row }">{{ formatMoney(row.credit_amount) }}</template>
      </el-table-column>
    </el-table>
    <el-empty v-if="!loading && tableData.length === 0" description="暂无分录数据" style="margin:40px 0" />
    <el-pagination v-if="entryTotal > pageSize" class="pagination" background layout="total, prev, pager, next"
      :total="entryTotal" :page-size="pageSize" v-model:current-page="currentPage" @current-change="loadEntries" />

    <!-- 一键生成对话框 -->
    <el-dialog v-model="generateDialogVisible" title="一键生成月度分录" width="420px">
      <el-form label-width="90px">
        <el-form-item label="选择月份">
          <el-date-picker v-model="generateMonth" type="month" value-format="YYYY-MM" style="width:100%" placeholder="选择月份" />
        </el-form-item>
        <el-form-item>
          <el-text type="warning" size="small">将生成所选月份全套会计分录，包含充值、消耗、返点、封户等类型。</el-text>
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="generateDialogVisible = false">取消</el-button>
        <el-button type="primary" :loading="submitting" @click="handleGenerate">生成</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script setup>
import { ref, onMounted } from 'vue'
import { ElMessage } from 'element-plus'
import { accountingApi } from '@/api/index.js'

const loading = ref(false)
const submitting = ref(false)
const tableData = ref([])
const summary = ref(null)
const filterType = ref('')
const filterDateRange = ref(null)
const entryTotal = ref(0)
const pageSize = ref(20)
const currentPage = ref(1)
const generateDialogVisible = ref(false)
const generateMonth = ref('')
const summaryMonth = ref('')

const entryTypes = [
  { label: '预收充值', value: 'prepay' },
  { label: '收入确认', value: 'revenue' },
  { label: '收入税额', value: 'revenue_tax' },
  { label: '成本确认', value: 'cost' },
  { label: '返点预估', value: 'rebate' },
  { label: '返点税额', value: 'rebate_tax' },
  { label: '封户', value: 'seal' },
  { label: '封户税额', value: 'seal_tax' },
  { label: '付款', value: 'payment' },
  { label: '进项税', value: 'input_tax' },
]

const formatMoney = (val) => {
  if (val == null) return '0.00'
  return Number(val).toLocaleString('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
}

const entryTypeColor = (t) => {
  const map = { prepay: '', revenue: 'success', revenue_tax: 'success', cost: 'danger', rebate: 'warning', rebate_tax: 'warning', seal: 'info', seal_tax: 'info', payment: '', input_tax: '' }
  return map[t] || 'info'
}

const entryTypeLabel = (t) => {
  const entry = entryTypes.find(e => e.value === t)
  return entry ? entry.label : (t || '-')
}

const loadEntries = async () => {
  loading.value = true
  try {
    const params = { page: currentPage.value, limit: pageSize.value }
    if (filterType.value) params.type = filterType.value
    if (filterDateRange.value && filterDateRange.value[0]) {
      params.start_date = filterDateRange.value[0]
      params.end_date = filterDateRange.value[1]
    }
    const res = await accountingApi.list(params)
    if (res && res.entries) {
      tableData.value = res.entries
      entryTotal.value = res.total || 0
    } else if (Array.isArray(res)) {
      tableData.value = res
      entryTotal.value = res.length
    } else {
      tableData.value = []
      entryTotal.value = 0
    }
  } finally {
    loading.value = false
  }
}

const loadSummary = async () => {
  const period = summaryMonth.value
  if (!period) return
  try {
    const res = await accountingApi.summary({ period })
    summary.value = res || null
  } catch (e) {
    // ignore
  }
}

const applyFilter = () => {
  currentPage.value = 1
  loadEntries()
}

const openGenerateDialog = () => {
  generateMonth.value = ''
  generateDialogVisible.value = true
}

const handleGenerate = async () => {
  if (!generateMonth.value) return ElMessage.warning('请选择月份')
  submitting.value = true
  try {
    await accountingApi.generate({ period: generateMonth.value })
    ElMessage.success('分录生成成功')
    generateDialogVisible.value = false
    loadEntries()
    if (summaryMonth.value) loadSummary()
  } finally {
    submitting.value = false
  }
}

onMounted(async () => {
  await loadEntries()
  // 默认加载 2026-05 汇总
  summaryMonth.value = '2026-05'
  await loadSummary()
})
</script>

<style scoped>
.page-container { padding: 0; }
.summary-row { margin-bottom: 16px; }
.sum-card { text-align: center; padding: 4px 0; }
.sum-label { font-size: 12px; color: #888; margin-bottom: 4px; }
.sum-value { font-size: 18px; font-weight: 700; color: #303133; }
.sum-value.green { color: #52c41a; }
.sum-value.red { color: #ff4d4f; }
.sum-value.blue { color: #1677ff; }
.sum-value.purple { color: #722ed1; }
.toolbar { display: flex; gap: 12px; margin-bottom: 16px; align-items: center; flex-wrap: wrap; }
.pagination { margin-top: 16px; justify-content: flex-end; }
</style>
