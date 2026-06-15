<template>
  <div class="page-container">
    <div class="toolbar">
      <el-button type="primary" :icon="Plus" @click="openDialog()">新增授信申请</el-button>
      <el-select v-model="filterStatus" placeholder="筛选状态" clearable style="width:160px" @change="applyFilter">
        <el-option label="待审批" value="pending" />
        <el-option label="已通过" value="approved" />
        <el-option label="已驳回" value="rejected" />
      </el-select>
    </div>

    <el-table :data="tableData" v-loading="loading" border stripe style="width:100%">
      <el-table-column prop="agent_name" label="一代名称" min-width="130" />
      <el-table-column prop="total_credit" label="申请额度" align="right" min-width="120">
        <template #default="{ row }">{{ formatMoney(row.total_credit) }}</template>
      </el-table-column>
      <el-table-column prop="used_credit" label="已用额度" align="right" min-width="120">
        <template #default="{ row }">{{ formatMoney(row.used_credit) }}</template>
      </el-table-column>
      <el-table-column label="剩余额度" align="right" min-width="120">
        <template #default="{ row }">{{ formatMoney(row.remaining_credit) }}</template>
      </el-table-column>
      <el-table-column prop="approval_status" label="审批状态" align="center" min-width="100">
        <template #default="{ row }">
          <el-tag :type="statusTagType(row.approval_status)" size="small">{{ statusLabel(row.approval_status) }}</el-tag>
        </template>
      </el-table-column>
      <el-table-column prop="created_at" label="申请时间" min-width="160" show-overflow-tooltip />
      <el-table-column prop="rejectReason" label="驳回原因" min-width="140" show-overflow-tooltip />
      <el-table-column label="操作" width="160" fixed="right">
        <template #default="{ row }">
          <template v-if="row.approval_status === 'pending'">
            <el-button link type="success" @click="handleApprove(row)">通过</el-button>
            <el-button link type="danger" @click="handleReject(row)">驳回</el-button>
          </template>
          <span v-else class="op-none">-</span>
        </template>
      </el-table-column>
    </el-table>
    <el-empty v-if="!loading && tableData.length === 0" description="暂无数据" style="margin:40px 0" />
    <el-pagination v-if="total > pageSize" class="pagination" background layout="total, prev, pager, next"
      :total="total" :page-size="pageSize" v-model:current-page="currentPage" @current-change="applyFilter" />

    <!-- 新增授信申请对话框 -->
    <el-dialog v-model="dialogVisible" title="新增授信申请" width="440px" @close="resetForm">
      <el-form ref="formRef" :model="form" :rules="rules" label-width="90px">
        <el-form-item label="选择一代" prop="agentId">
          <el-select v-model="form.agentId" placeholder="请选择一代" style="width:100%" filterable>
            <el-option v-for="a in agents" :key="a.id" :label="a.name" :value="a.id" />
          </el-select>
        </el-form-item>
        <el-form-item label="授信额度" prop="amount">
          <el-input-number v-model="form.amount" :min="0" :precision="2" :step="10000" style="width:100%" placeholder="请输入金额" />
        </el-form-item>
        <el-form-item label="备注">
          <el-input v-model="form.remark" type="textarea" :rows="2" />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="dialogVisible = false">取消</el-button>
        <el-button type="primary" :loading="submitting" @click="handleSubmit">提交申请</el-button>
      </template>
    </el-dialog>

    <!-- 驳回原因对话框 -->
    <el-dialog v-model="rejectDialogVisible" title="驳回原因" width="380px">
      <el-input v-model="rejectReason" type="textarea" :rows="3" placeholder="请输入驳回原因" />
      <template #footer>
        <el-button @click="rejectDialogVisible = false">取消</el-button>
        <el-button type="danger" :loading="submitting" @click="confirmReject">确认驳回</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script setup>
import { ref, reactive, onMounted } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import { Plus } from '@element-plus/icons-vue'
import { creditApi, agentApi } from '@/api/index.js'

const loading = ref(false)
const submitting = ref(false)
const allData = ref([])
const tableData = ref([])
const agents = ref([])
const filterStatus = ref('')
const total = ref(0)
const pageSize = ref(20)
const currentPage = ref(1)
const dialogVisible = ref(false)
const rejectDialogVisible = ref(false)
const rejectReason = ref('')
const formRef = ref(null)
let rejectTarget = null

const form = reactive({ agentId: null, amount: null, remark: '' })
const rules = {
  agentId: [{ required: true, message: '请选择一代', trigger: 'change' }],
  amount: [{ required: true, message: '请输入额度', trigger: 'blur' }],
}

const formatMoney = (val) => {
  if (val == null) return '0.00'
  return Number(val).toLocaleString('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
}

const statusTagType = (s) => ({ pending: 'warning', approved: 'success', rejected: 'danger' }[s] || 'info')
const statusLabel = (s) => ({ pending: '待审批', approved: '已通过', rejected: '已驳回' }[s] || s)

const loadData = async () => {
  loading.value = true
  try {
    const [creditsRes, agentsRes] = await Promise.allSettled([creditApi.list(), agentApi.list()])
    if (creditsRes.status === 'fulfilled') allData.value = Array.isArray(creditsRes.value) ? creditsRes.value : (creditsRes.value?.data || creditsRes.value?.list || [])
    if (agentsRes.status === 'fulfilled') agents.value = Array.isArray(agentsRes.value) ? agentsRes.value : (agentsRes.value?.data || agentsRes.value?.list || [])
    applyFilter()
  } finally {
    loading.value = false
  }
}

const applyFilter = () => {
  const s = filterStatus.value
  const filtered = s ? allData.value.filter(r => r.approval_status === s) : allData.value
  total.value = filtered.length
  const start = (currentPage.value - 1) * pageSize.value
  tableData.value = filtered.slice(start, start + pageSize.value)
}

const openDialog = () => {
  Object.assign(form, { agentId: null, amount: null, remark: '' })
  dialogVisible.value = true
}

const resetForm = () => formRef.value?.resetFields()

const handleSubmit = async () => {
  const valid = await formRef.value?.validate().catch(() => false)
  if (!valid) return
  submitting.value = true
  try {
    await creditApi.create({ agent_id: form.agentId, total_credit: form.amount, remark: form.remark })
    ElMessage.success('授信申请提交成功')
    dialogVisible.value = false
    loadData()
  } finally {
    submitting.value = false
  }
}

const handleApprove = async (row) => {
  await ElMessageBox.confirm(`确定审批通过「${row.agent_name}」的授信申请（${formatMoney(row.total_credit)} 元）吗？`, '确认', { type: 'warning' })
  await creditApi.approve(row.id)
  ElMessage.success('审批通过')
  loadData()
}

const handleReject = (row) => {
  rejectTarget = row
  rejectReason.value = ''
  rejectDialogVisible.value = true
}

const confirmReject = async () => {
  if (!rejectReason.value.trim()) return ElMessage.warning('请输入驳回原因')
  submitting.value = true
  try {
    await creditApi.reject(rejectTarget.id, { reason: rejectReason.value })
    ElMessage.success('已驳回')
    rejectDialogVisible.value = false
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
.op-none { color: #bbb; font-size: 13px; }
</style>
