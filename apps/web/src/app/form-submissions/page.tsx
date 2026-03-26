'use client'

import { useState, useEffect, useCallback } from 'react'
import { fetchApi } from '@/lib/api'
import Header from '@/components/layout/header'
import { useAccount } from '@/contexts/account-context'

interface Form {
  id: string
  name: string
  submitCount?: number
}

interface Submission {
  id: string
  formId: string
  friendId: string
  friendName?: string
  data: Record<string, unknown>
  createdAt: string
}

interface FormField {
  name: string
  label: string
  type: 'text' | 'textarea' | 'select' | 'radio' | 'checkbox'
  required: boolean
  options: string[]
}

const WORKER_BASE = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8787'

const PAGE_SIZE = 20
const FIELD_TYPES = [
  { value: 'text', label: 'テキスト' },
  { value: 'textarea', label: 'テキスト（長文）' },
  { value: 'select', label: 'プルダウン' },
  { value: 'radio', label: 'ラジオボタン' },
  { value: 'checkbox', label: 'チェックボックス' },
] as const

export default function FormSubmissionsPage() {
  const { selectedAccountId } = useAccount()
  const [forms, setForms] = useState<Form[]>([])
  const [selectedFormId, setSelectedFormId] = useState<string | null>(null)
  const [submissions, setSubmissions] = useState<Submission[]>([])
  const [loading, setLoading] = useState(true)
  const [subLoading, setSubLoading] = useState(false)
  const [page, setPage] = useState(1)
  const [fieldLabels, setFieldLabels] = useState<Record<string, string>>({})

  const [copiedFormId, setCopiedFormId] = useState<string | null>(null)

  // Create form state
  const [showCreate, setShowCreate] = useState(false)
  const [createName, setCreateName] = useState('')
  const [createDesc, setCreateDesc] = useState('')
  const [createFields, setCreateFields] = useState<FormField[]>([])
  const [saveToMetadata, setSaveToMetadata] = useState(true)
  const [creating, setCreating] = useState(false)
  const [createError, setCreateError] = useState('')

  const addField = () => {
    setCreateFields((prev) => [
      ...prev,
      { name: `field_${prev.length + 1}`, label: '', type: 'text', required: false, options: [] },
    ])
  }

  const updateField = (index: number, patch: Partial<FormField>) => {
    setCreateFields((prev) => prev.map((f, i) => (i === index ? { ...f, ...patch } : f)))
  }

  const removeField = (index: number) => {
    setCreateFields((prev) => prev.filter((_, i) => i !== index))
  }

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!createName.trim() || createFields.length === 0) return
    // Validate all fields have labels
    if (createFields.some((f) => !f.label.trim())) {
      setCreateError('すべてのフィールドにラベルを入力してください')
      return
    }
    setCreating(true)
    setCreateError('')
    try {
      const res = await fetchApi<{ success: boolean; error?: string }>('/api/forms', {
        method: 'POST',
        body: JSON.stringify({
          name: createName,
          description: createDesc || null,
          fields: createFields.map((f) => ({
            name: f.name,
            label: f.label,
            type: f.type,
            required: f.required,
            ...(f.options.length > 0 ? { options: f.options } : {}),
          })),
          saveToMetadata,
        }),
      })
      if (res.success) {
        setShowCreate(false)
        setCreateName('')
        setCreateDesc('')
        setCreateFields([])
        setSaveToMetadata(true)
        loadForms()
      } else {
        setCreateError(res.error || '作成に失敗しました')
      }
    } catch {
      setCreateError('作成に失敗しました')
    }
    setCreating(false)
  }

  const loadForms = useCallback(async () => {
    setLoading(true)
    try {
      const res = await fetchApi<{ success: boolean; data: Form[] }>('/api/forms')
      if (res.success) setForms(res.data)
    } catch { /* silent */ }
    setLoading(false)
  }, [])

  useEffect(() => { loadForms() }, [loadForms])

  const loadSubmissions = useCallback(async (formId: string) => {
    setSubLoading(true)
    setPage(1)
    try {
      // Load form definition for field labels
      const formRes = await fetchApi<{ success: boolean; data: { fields: Array<{ name: string; label: string }> } }>(`/api/forms/${formId}`)

      const res = await fetchApi<{ success: boolean; data: (Submission & { friendName?: string })[] }>(`/api/forms/${formId}/submissions`)

      // Guard against race condition: only update if this form is still selected
      setSelectedFormId((current) => {
        if (current !== formId) return current
        if (formRes.success && formRes.data.fields) {
          const labels: Record<string, string> = {}
          const fields = typeof formRes.data.fields === 'string' ? JSON.parse(formRes.data.fields) : formRes.data.fields
          for (const f of fields) labels[f.name] = f.label
          setFieldLabels(labels)
        }
        if (res.success) {
          setSubmissions(res.data.map((s) => ({
            ...s,
            data: typeof s.data === 'string' ? JSON.parse(s.data) : s.data,
            friendName: s.friendName || '不明',
          })))
        }
        return current
      })
    } catch { /* silent */ }
    // Only clear loading if this form is still selected
    setSelectedFormId((current) => {
      if (current === formId) setSubLoading(false)
      return current
    })
  }, [selectedAccountId])

  const handleSelectForm = (formId: string) => {
    setSelectedFormId(formId)
    loadSubmissions(formId)
  }

  // Pagination
  const totalPages = Math.ceil(submissions.length / PAGE_SIZE)
  const paged = submissions.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE)

  // Get all unique field keys
  const fieldKeys = submissions.length > 0
    ? [...new Set(submissions.flatMap(s => Object.keys(s.data)))]
    : []

  return (
    <div>
      <Header
        title="フォーム回答"
        description="フォーム送信データの一覧"
        action={
          <button
            onClick={() => { setShowCreate(true); if (createFields.length === 0) addField() }}
            className="px-4 py-2 min-h-[44px] bg-green-600 text-white text-sm font-medium rounded-lg hover:bg-green-700 transition-colors"
          >
            + フォームを作成
          </button>
        }
      />

      {showCreate && (
        <div className="bg-white rounded-lg border border-gray-200 p-6 mb-6">
          <h3 className="text-lg font-semibold text-gray-900 mb-4">新しいフォームを作成</h3>
          <form onSubmit={handleCreate} className="space-y-5">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">フォーム名 *</label>
              <input
                type="text"
                value={createName}
                onChange={(e) => setCreateName(e.target.value)}
                placeholder="例: ヒアリングシート、お客様アンケート"
                className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-green-500"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">説明</label>
              <input
                type="text"
                value={createDesc}
                onChange={(e) => setCreateDesc(e.target.value)}
                placeholder="フォームの用途や備考（任意）"
                className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-green-500"
              />
            </div>

            {/* Field builder */}
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-2">質問項目</label>
              <div className="space-y-3">
                {createFields.map((field, idx) => (
                  <div key={idx} className="border border-gray-200 rounded-lg p-4 bg-gray-50">
                    <div className="flex items-start gap-3">
                      <span className="text-xs font-bold text-gray-400 mt-2 shrink-0">Q{idx + 1}</span>
                      <div className="flex-1 space-y-2">
                        <div className="flex gap-2">
                          <input
                            type="text"
                            value={field.label}
                            onChange={(e) => updateField(idx, { label: e.target.value, name: e.target.value.replace(/\s+/g, '_').toLowerCase() || `field_${idx + 1}` })}
                            placeholder="質問文（例: お名前、年齢、好きな色）"
                            className="flex-1 px-3 py-1.5 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-green-500"
                          />
                          <select
                            value={field.type}
                            onChange={(e) => updateField(idx, { type: e.target.value as FormField['type'] })}
                            className="px-2 py-1.5 border border-gray-300 rounded-lg text-sm bg-white focus:outline-none focus:ring-2 focus:ring-green-500"
                          >
                            {FIELD_TYPES.map((t) => (
                              <option key={t.value} value={t.value}>{t.label}</option>
                            ))}
                          </select>
                        </div>
                        {(field.type === 'select' || field.type === 'radio' || field.type === 'checkbox') && (
                          <div>
                            <input
                              type="text"
                              value={field.options.join(', ')}
                              onChange={(e) => updateField(idx, { options: e.target.value.split(',').map((s) => s.trim()).filter(Boolean) })}
                              placeholder="選択肢をカンマ区切りで入力（例: 赤, 青, 緑）"
                              className="w-full px-3 py-1.5 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-green-500"
                            />
                          </div>
                        )}
                        <label className="flex items-center gap-1.5 text-xs text-gray-500 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={field.required}
                            onChange={(e) => updateField(idx, { required: e.target.checked })}
                            className="rounded"
                          />
                          必須
                        </label>
                      </div>
                      <button
                        type="button"
                        onClick={() => removeField(idx)}
                        className="text-gray-400 hover:text-red-500 text-lg shrink-0 mt-1"
                      >
                        ×
                      </button>
                    </div>
                  </div>
                ))}
              </div>
              <button
                type="button"
                onClick={addField}
                className="mt-2 px-3 py-1.5 text-sm text-green-600 border border-green-300 rounded-lg hover:bg-green-50 transition-colors"
              >
                + 質問を追加
              </button>
            </div>

            <label className="flex items-center gap-2 text-sm text-gray-700 cursor-pointer">
              <input
                type="checkbox"
                checked={saveToMetadata}
                onChange={(e) => setSaveToMetadata(e.target.checked)}
                className="rounded"
              />
              回答をフレンドのメタデータに自動保存する
            </label>

            {createError && <p className="text-sm text-red-600">{createError}</p>}
            <div className="flex gap-3">
              <button
                type="submit"
                disabled={creating || !createName.trim() || createFields.length === 0}
                className="px-4 py-2 bg-green-600 text-white text-sm font-medium rounded-lg hover:bg-green-700 disabled:opacity-50 transition-colors"
              >
                {creating ? '作成中...' : '作成'}
              </button>
              <button
                type="button"
                onClick={() => { setShowCreate(false); setCreateError('') }}
                className="px-4 py-2 text-sm font-medium text-gray-600 bg-gray-100 hover:bg-gray-200 rounded-lg transition-colors"
              >
                キャンセル
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Form cards */}
      {loading ? (
        <div className="bg-white rounded-lg border border-gray-200 p-8 text-center text-gray-400 mb-6">読み込み中...</div>
      ) : forms.length === 0 ? (
        <div className="bg-white rounded-lg border border-gray-200 p-8 text-center text-gray-400 mb-6">
          フォームがまだ作成されていません。右上の「+ フォームを作成」から始めましょう。
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 mb-6">
          {forms.map((form) => {
            const isSelected = selectedFormId === form.id
            return (
              <div
                key={form.id}
                onClick={() => handleSelectForm(form.id)}
                className={`bg-white rounded-xl border-2 p-4 cursor-pointer transition-all ${
                  isSelected ? 'border-green-500 shadow-md' : 'border-gray-100 hover:border-gray-300'
                }`}
              >
                <div className="flex items-start justify-between mb-2">
                  <h3 className={`text-sm font-bold ${isSelected ? 'text-green-700' : 'text-gray-900'}`}>{form.name}</h3>
                  <span className="text-xs text-gray-400 shrink-0 ml-2">{form.submitCount ?? 0} 件</span>
                </div>
                <div className="flex items-center gap-2 mt-3">
                  <button
                    onClick={(e) => {
                      e.stopPropagation()
                      const url = `${WORKER_BASE}/form/${form.id}`
                      navigator.clipboard.writeText(url)
                      setCopiedFormId(form.id)
                      setTimeout(() => setCopiedFormId(null), 2000)
                    }}
                    className={`px-3 py-1 text-xs rounded-md border transition-colors ${
                      copiedFormId === form.id
                        ? 'bg-green-50 text-green-600 border-green-200'
                        : 'text-blue-500 border-blue-200 hover:bg-blue-50'
                    }`}
                  >
                    {copiedFormId === form.id ? '✓ コピー済' : 'URLをコピー'}
                  </button>
                  <a
                    href={`${WORKER_BASE}/form/${form.id}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={(e) => e.stopPropagation()}
                    className="px-3 py-1 text-xs text-gray-500 border border-gray-200 rounded-md hover:bg-gray-50 transition-colors"
                  >
                    プレビュー
                  </a>
                </div>
              </div>
            )
          })}
        </div>
      )}

      {/* Stats */}
      {selectedFormId && !subLoading && submissions.length > 0 && (
        <div className="mb-4 text-sm text-gray-500">
          全 <span className="font-bold text-gray-900">{submissions.length}</span> 件の回答
        </div>
      )}

      {/* Table */}
      {selectedFormId && (
        subLoading ? (
          <div className="bg-white rounded-lg border border-gray-200 p-8 text-center text-gray-400">読み込み中...</div>
        ) : submissions.length === 0 ? (
          <div className="bg-white rounded-lg border border-gray-200 p-8 text-center text-gray-400">回答がありません</div>
        ) : (
          <>
            <div className="bg-white rounded-lg border border-gray-200 overflow-x-auto">
              <table className="w-full min-w-[800px]">
                <thead className="bg-gray-50 border-b border-gray-200">
                  <tr>
                    <th className="px-4 py-3 text-left text-xs font-semibold text-gray-500 uppercase whitespace-nowrap">名前</th>
                    <th className="px-4 py-3 text-left text-xs font-semibold text-gray-500 uppercase whitespace-nowrap">日時</th>
                    {fieldKeys.map((key) => (
                      <th key={key} className="px-4 py-3 text-left text-xs font-semibold text-gray-500 uppercase whitespace-nowrap">
                        {fieldLabels[key] || key}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {paged.map((sub) => (
                    <tr key={sub.id} className="hover:bg-gray-50">
                      <td className="px-4 py-3 text-sm font-medium text-gray-900 whitespace-nowrap">{sub.friendName}</td>
                      <td className="px-4 py-3 text-xs text-gray-400 whitespace-nowrap">
                        {new Date(sub.createdAt).toLocaleString('ja-JP', {
                          month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit',
                        })}
                      </td>
                      {fieldKeys.map((key) => (
                        <td key={key} className="px-4 py-3 text-sm text-gray-700 max-w-[200px] truncate">
                          {Array.isArray(sub.data[key])
                            ? (sub.data[key] as string[]).join(', ')
                            : (sub.data[key] !== null && sub.data[key] !== undefined && sub.data[key] !== '') ? String(sub.data[key]) : '-'}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Pagination */}
            {totalPages > 1 && (
              <div className="flex items-center justify-between mt-4">
                <p className="text-xs text-gray-400">
                  {(page - 1) * PAGE_SIZE + 1}〜{Math.min(page * PAGE_SIZE, submissions.length)} 件 / 全{submissions.length}件
                </p>
                <div className="flex gap-2">
                  <button
                    onClick={() => setPage(p => Math.max(1, p - 1))}
                    disabled={page === 1}
                    className="px-3 py-1.5 text-sm rounded-lg border border-gray-200 disabled:opacity-30 hover:bg-gray-50"
                  >
                    前へ
                  </button>
                  <span className="px-3 py-1.5 text-sm text-gray-500">{page} / {totalPages}</span>
                  <button
                    onClick={() => setPage(p => Math.min(totalPages, p + 1))}
                    disabled={page === totalPages}
                    className="px-3 py-1.5 text-sm rounded-lg border border-gray-200 disabled:opacity-30 hover:bg-gray-50"
                  >
                    次へ
                  </button>
                </div>
              </div>
            )}
          </>
        )
      )}
    </div>
  )
}
