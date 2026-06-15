<template>
  <div class="page-container">
    <!-- 顶部操作栏 -->
    <div class="toolbar">
      <el-button type="primary" :icon="Plus" @click="openDialog()">新增一代</el-button>
      <el-input v-model="searchText" placeholder="搜索名称/对接人" clearable style="width:220px" @input="handleSearch">
        <template #prefix><el-icon><Search /></el-icon></template>
      </el-input>
    </div>

    <!-- 表格 -->
    <el-table :data="tableData" v-loading="loading" border stripe style="width:100%" @row-click="() => {}">
      <el-table-column prop="name" label="一代名称" min-width="130" />
      <el-table-column prop="contact_person" label="对接人" min-width="100" />
      <el-table-column prop="rebate_rate" label="返点比例" align="center" min-width="100">
        <template #default="{ row }">{{ row.rebate_rate != null ? (row.rebate_rate * 100).toFixed(1) + '%' : '-' }}</template>
      </el-table-column>
      <el-table-column prop="payment_term" label="账期" align="center" min-width="90">
        <template #default="{ row }">{{ row.payment_term ?? '-' }}</template>
      </el-table-column>
      <el-table-column prop="invoice_requirement" label="开票要求" min-width="150" show-overflow-tooltip />
      <el-table-column label="操作" width="150" fixed="right">
        <template #default="{ row }">
          <el-button link type="primary" :icon="Edit" @click.stop="openDialog(row)">编辑</el-button>
          <el-button link type="danger" :icon="Delete" @click.stop="handleDelete(row)">删除</el-button>
        </template>
      </el-table-column>
    </el-table>
    <el-empty v-if="!loading && tableData.length === 0" description="暂无数据" style="margin:40px 0" />
    <el-pagination v-if="total > pageSize" class="pagination" background layout="total, prev, pager, next"
      :total="total" :page-size="pageSize" v-model:current-page="currentPage" @current-change="loadData" />

    <!-- 新增/编辑对话框 -->
    <el-dialog v-model="dialogVisible" :title="isEdit ? '编辑一代' : '新增一代'" width="480px" @close="resetForm">
      <el-form ref="formRef" :model="form" :rules="rules" label-width="90px">
        <el-form-item label="一代名称" prop="name">
          <el-input v-model="form.name" placeholder="请输入一代名称" />
        </el-form-item>
        <el-form-item label="对接人" prop="contactPerson">
          <el-input v-model="form.contactPerson" placeholder="请输入对接人姓名" />
        </el-form-item>
        <el-form-item label="返点比例" prop="rebateRate">
          <el-input-number v-model="form.rebateRate" :min="0" :max="100" :precision="2" :step="0.5" style="width:100%">
            <template #suffix>%</template>
          </el-input-number>
        </el-form-item>
        <el-form-item label="账期(天)" prop="paymentTerms">
          <el-select v-model="form.paymentTerms" placeholder="选择账期" style="width:100%">
            <el-option label="7天" :value="7" />
            <el-option label="15天" :value="15" />
            <el-option label="30天" :value="30" />
            <el-option label="45天" :value="45" />
            <el-option label="60天" :value="60" />
          </el-select>
        </el-form-item>
        <el-form-item label="开票要求" prop="invoiceRequirement">
          <el-input v-model="form.invoiceRequirement" type="textarea" :rows="3" placeholder="请输入开票要求" />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="dialogVisible = false">取消</el-button>
        <el-button type="primary" :loading="submitting" @click="handleSubmit">确定</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script setup>
import { ref, reactive, onMounted } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import { Plus, Search, Edit, Delete } from '@element-plus/icons-vue'
import { agentApi } from '@/api/index.js'

const loading = ref(false)
const submitting = ref(false)
const allData = ref([])
const tableData = ref([])
const searchText = ref('')
const total = ref(0)
const pageSize = ref(20)
const currentPage = ref(1)
const dialogVisible = ref(false)
const isEdit = ref(false)
const formRef = ref(null)

const form = reactive({ name: '', contactPerson: '', rebateRate: null, paymentTerms: null, invoiceRequirement: '' })

const rules = {
  name: [{ required: true, message: '请输入一代名称', trigger: 'blur' }],
  contactPerson: [{ required: true, message: '请输入对接人', trigger: 'blur' }],
}

let editId = null

const loadData = async () => {
  loading.value = true
  try {
    const res = await agentApi.list()
    allData.value = Array.isArray(res) ? res : (res.data || res.list || [])
    applySearch()
  } finally {
    loading.value = false
  }
}

const applySearch = () => {
  const kw = searchText.value.trim().toLowerCase()
  const filtered = kw
    ? allData.value.filter(r => (r.name || '').toLowerCase().includes(kw) || (r.contact_person || '').toLowerCase().includes(kw))
    : allData.value
  total.value = filtered.length
  const start = (currentPage.value - 1) * pageSize.value
  tableData.value = filtered.slice(start, start + pageSize.value)
}

const handleSearch = () => {
  currentPage.value = 1
  applySearch()
}

const openDialog = (row = null) => {
  isEdit.value = !!row
  editId = row ? row.id : null
  if (row) {
    Object.assign(form, { name: row.name, contactPerson: row.contact_person, rebateRate: row.rebate_rate != null ? row.rebate_rate * 100 : null, paymentTerms: row.payment_term, invoiceRequirement: row.invoice_requirement })
  } else {
    Object.assign(form, { name: '', contactPerson: '', rebateRate: null, paymentTerms: null, invoiceRequirement: '' })
  }
  dialogVisible.value = true
}

const resetForm = () => {
  formRef.value?.resetFields()
}

const handleSubmit = async () => {
  const valid = await formRef.value?.validate().catch(() => false)
  if (!valid) return
  submitting.value = true
  try {
    if (isEdit.value) {
      await agentApi.update(editId, { name: form.name, contact_person: form.contactPerson, rebate_rate: form.rebateRate != null ? form.rebateRate / 100 : 0, payment_term: form.paymentTerms, invoice_requirement: form.invoiceRequirement })
      ElMessage.success('编辑成功')
    } else {
      await agentApi.create({ name: form.name, contact_person: form.contactPerson, rebate_rate: form.rebateRate != null ? form.rebateRate / 100 : 0, payment_term: form.paymentTerms, invoice_requirement: form.invoiceRequirement })
      ElMessage.success('新增成功')
    }
    dialogVisible.value = false
    loadData()
  } finally {
    submitting.value = false
  }
}

const handleDelete = async (row) => {
  await ElMessageBox.confirm(`确定删除「${row.name}」吗？`, '提示', { type: 'warning' })
  await agentApi.delete(row.id)
  ElMessage.success('删除成功')
  loadData()
}

onMounted(loadData)
</script>

<style scoped>
.page-container { padding: 0; }
.toolbar { display: flex; gap: 12px; margin-bottom: 16px; align-items: center; }
.pagination { margin-top: 16px; justify-content: flex-end; }
</style>
