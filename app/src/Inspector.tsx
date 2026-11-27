/**
 * Property panel.
 *
 * Edits are expressed as source mutations (attr / content / rename), never as canvas-local state:
 * the file is the design, so anything changed here must be readable in the source one second later.
 */

import { useMemo, useState } from 'react'
import type { EditableTarget, PageView } from './api.ts'
import { attrLabel, groupedKeys } from './attr-labels.ts'

export interface InspectorProps {
  page: PageView | null
  target: EditableTarget | null
  readonly: boolean
  /** Preview edits stay in memory, so the Ctrl+S hint only belongs in the workbench */
  canSave: boolean
  pages: PageView[]
  onAttr: (key: string, value: string | null) => void
  onContent: (content: string) => void
  onRename: (name: string) => void
  onDeletePage: () => void
  onJumpLine: (line: number) => void
  onSelectPage: (key: string) => void
  /** How many elements the selection holds; the fields below still describe the primary one */
  selectionCount: number
  /** Source range of the selection, or null when nothing is selected */
  defineRange: { from: number; to: number } | null
  /** Lift the selection into a `@define` component under this name */
  onDefine: (name: string) => void
  /** Draw the selected table as a chart of this kind, bound to the table */
  onChart: (kind: 'line' | 'bar' | 'pie') => void
  /** Drop `hidden` from the node on this line */
  onUnhide: (line: number) => void
}

/**
 * Elements the page is hiding.
 *
 * A hidden element is off the canvas, so it has no box to click: this list is the way back. It
 * reads `page.targets` (the AST), not the layout, which is why it can show what is not drawn.
 */
function HiddenList({
  page,
  readonly,
  showPage,
  onJumpLine,
  onUnhide,
}: {
  page: PageView
  readonly: boolean
  /** With no page selected the list covers the whole document, so each row names its page */
  showPage?: boolean
  onJumpLine: (line: number) => void
  onUnhide: (line: number) => void
}) {
  const hidden = page.targets.filter((t) => t.hidden)
  if (hidden.length === 0) return null
  return (
    <div className="field">
      <label>{showPage ? `${page.name} · ` : ''}隐藏的元素 · {hidden.length}</label>
      {hidden.map((t) => (
        <div className="hidden-row" key={t.nodeId}>
          <button className="link" onClick={() => onJumpLine(t.line)}>
            {t.name ? `@${t.define ?? t.name}` : '文本'} · L{t.line}
          </button>
          {!readonly && <button onClick={() => onUnhide(t.line)}>显示</button>}
        </div>
      ))}
    </div>
  )
}

function AttrRow({
  name,
  value,
  disabled,
  onCommit,
  onRemove,
}: {
  name: string
  value: string
  disabled: boolean
  onCommit: (next: string) => void
  onRemove: () => void
}) {
  const [draft, setDraft] = useState(value)
  const commit = () => {
    if (draft !== value) onCommit(draft)
  }
  // The label is the readable name; the key stays in the tooltip so the source attribute is findable
  const label = attrLabel(name)
  return (
    <div className="attr-row">
      <label title={`${label} · 源码属性 ${name}`}>{label}</label>
      <input
        value={draft}
        disabled={disabled}
        spellCheck={false}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === 'Enter') (e.target as HTMLInputElement).blur()
          if (e.key === 'Escape') {
            setDraft(value)
            ;(e.target as HTMLInputElement).blur()
          }
        }}
      />
      <button className="ghost" disabled={disabled} onClick={onRemove} title={`删除 ${label}（${name}）`}>
        ×
      </button>
    </div>
  )
}

/**
 * Attribute picker.
 *
 * A native <select> cannot be styled past the OS widget, and 80 options in one flat list is
 * unusable anyway. This is a button plus a popover with a filter box; the value it reports is
 * always the raw source key, the readable label is presentation only.
 */
function AttrPicker({
  groups,
  value,
  onChange,
}: {
  groups: { group: string; keys: string[] }[]
  value: string
  onChange: (key: string) => void
}) {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const q = query.trim().toLowerCase()
  const shown = groups
    .map((g) => ({
      group: g.group,
      keys: g.keys.filter((k) => !q || attrLabel(k).toLowerCase().includes(q) || k.toLowerCase().includes(q)),
    }))
    .filter((g) => g.keys.length > 0)

  return (
    <div className="picker">
      <button
        type="button"
        className={`picker-btn${open ? ' is-open' : ''}`}
        onClick={() => setOpen((o) => !o)}
        title={value ? `源码属性 ${value}` : '选择一个属性'}
      >
        <span className={value ? '' : 'ph'}>{value ? attrLabel(value) : '选择属性…'}</span>
        <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true">
          <path d="M2 3.6 L5 6.8 L8 3.6" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
        </svg>
      </button>
      {open && (
        <>
          {/* Click-away layer: closing on blur loses clicks that land on the list itself */}
          <div className="picker-away" onClick={() => setOpen(false)} />
          <div className="picker-pop">
            <input
              autoFocus
              className="picker-search"
              placeholder="搜索属性"
              value={query}
              spellCheck={false}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Escape') setOpen(false)
              }}
            />
            <div className="picker-list">
              {shown.length === 0 && <p className="empty">没有匹配的属性。</p>}
              {shown.map((g) => (
                <div className="picker-group" key={g.group}>
                  <div className="picker-group-name">{g.group}</div>
                  {g.keys.map((k) => (
                    <button
                      type="button"
                      key={k}
                      className={`picker-item${k === value ? ' on' : ''}`}
                      onClick={() => {
                        onChange(k)
                        setOpen(false)
                        setQuery('')
                      }}
                    >
                      <span className="lbl">{attrLabel(k)}</span>
                      {/* Only worth showing when it differs: 'gap gap' is noise */}
                      {attrLabel(k) !== k && <span className="key">{k}</span>}
                    </button>
                  ))}
                </div>
              ))}
            </div>
          </div>
        </>
      )}
    </div>
  )
}

export function Inspector(props: InspectorProps) {
  const {
    page,
    target,
    readonly,
    canSave,
    pages,
    onAttr,
    onContent,
    onRename,
    onDeletePage,
    onJumpLine,
    onSelectPage,
    selectionCount,
    defineRange,
    onDefine,
    onChart,
    onUnhide,
  } = props
  const [defineName, setDefineName] = useState('')
  const existing = useMemo(() => Object.entries(target?.attrs ?? {}), [target])
  const [newKey, setNewKey] = useState('')
  const [newValue, setNewValue] = useState('')
  // Deleting a page cannot be undone with Ctrl+Z once written, so ask first. The prompt is inline
  // rather than a native dialog: window.confirm is blocked in embedded webviews.
  const [confirmFor, setConfirmFor] = useState<string | null>(null)

  // Grouped for the dropdown: 80 flat keys are unreadable, six categories are scannable. The option
  // value stays the raw key, so choosing "background" still writes `bg=`.
  const candidateGroups = useMemo(() => {
    const keys = target?.editableKeys ?? []
    return groupedKeys(keys.filter((k) => !(k in (target?.attrs ?? {}))))
  }, [target])

  const candidateCount = useMemo(() => candidateGroups.reduce((n, g) => n + g.keys.length, 0), [candidateGroups])

  if (!page) {
    return (
      <aside className="panel inspector">
        <h3>属性</h3>
        {pages.length === 0 ? (
          <p className="empty">还没有页面。用顶部 ＋ 新建。</p>
        ) : (
          <>
            <p className="empty">在画布上点选一个元素。</p>
            <div className="hints">
              <div>拖动空白处 平移画布</div>
              <div>拖动元素 同级重排</div>
              <div>
                <kbd>Ctrl</kbd> / <kbd>Alt</kbd> + 拖动 自由摆放
              </div>
              <div>
                <kbd>Ctrl</kbd> + 滚轮 缩放 · <kbd>F</kbd> 适应画布
              </div>
              <div>
                <kbd>E</kbd> 打开源码
              </div>
              {canSave && (
                <div>
                  <kbd>Ctrl</kbd> + <kbd>S</kbd> 保存
                </div>
              )}
            </div>
            {/* Nothing is selected, but hidden elements have no box to click - list them here or
                clearing the selection would strand them until the page is picked again */}
            {pages.map((p) => (
              <HiddenList
                key={p.id}
                page={p}
                readonly={readonly}
                showPage
                onJumpLine={onJumpLine}
                onUnhide={onUnhide}
              />
            ))}
            <h3>文档</h3>
            <div className="meta-grid">
              <span>页面</span>
              <b>{pages.length}</b>
              <span>元素</span>
              <b>{pages.reduce((n, p) => n + p.targets.length, 0)}</b>
            </div>
          </>
        )}
      </aside>
    )
  }

  if (!target) {
    return (
      <aside className="panel inspector">
        <h3>页面</h3>
        <div className="field">
          <label>名称</label>
          <input
            key={`${page.id}:${page.name}`}
            defaultValue={page.name}
            disabled={readonly}
            onBlur={(e) => {
              const next = e.target.value.trim()
              if (next && next !== page.name) onRename(next)
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter') (e.target as HTMLInputElement).blur()
            }}
          />
        </div>
        <div className="meta-grid">
          <span>画布</span>
          <b>
            {page.width} × {page.height}
          </b>
          <span>主题</span>
          <b>{page.theme}</b>
          <span>位置</span>
          <b>
            {page.x ?? '自动'}, {page.y ?? '自动'}
          </b>
          <span>源码</span>
          <b>
            <button className="link" onClick={() => onJumpLine(page.line)}>
              第 {page.line} 行
            </button>
          </b>
        </div>
        <div className="field">
          <label>页面跳转</label>
          <select
            value=""
            onChange={(e) => e.target.value && onSelectPage(e.target.value)}
            disabled={pages.length < 2}
          >
            <option value="">选择另一个页面…</option>
            {pages
              .filter((p) => p.key !== page.key)
              .map((p) => (
                <option key={p.id} value={p.key}>
                  {p.name}
                </option>
              ))}
          </select>
        </div>
        {!readonly &&
          (confirmFor === page.key ? (
            <div className="confirm-row">
              <button
                className="danger"
                onClick={() => {
                  setConfirmFor(null)
                  onDeletePage()
                }}
              >
                确认删除
              </button>
              <button onClick={() => setConfirmFor(null)}>取消</button>
            </div>
          ) : (
            <button className="danger" onClick={() => setConfirmFor(page.key)}>
              删除这个页面
            </button>
          ))}
        <HiddenList page={page} readonly={readonly} onJumpLine={onJumpLine} onUnhide={onUnhide} />
      </aside>
    )
  }

  // A text row is the only target without a component name. An instance of a user component is
  // labelled with the component the author wrote, not the root it expanded into.
  const shown = target.define ?? target.name
  const typeLabel = shown ? `@${shown}` : '文本'
  // A chart bound to a table says where its numbers come from; the derived fields are hidden from
  // the picker server-side, so nobody edits a value the next render would overwrite
  const isChart = target.name?.startsWith('chart-') ?? false
  const boundChart = isChart ? target.attrs.from : undefined

  return (
    <aside className="panel inspector">
      <h3>属性</h3>
      <div className="crumb">
        <button className="link" onClick={() => onJumpLine(target.line)}>
          {page.name}
        </button>
        <span>›</span>
        <span className="type">{typeLabel}</span>
        <span className="line">L{target.line}</span>
      </div>
      {selectionCount > 1 && (
        <p className="note">
          已选 {selectionCount} 个元素，下面的属性只作用于最后一个（{typeLabel}）。
        </p>
      )}

      {/* Hiding is a source attribute, so it survives save / reload and every backend agrees. The
          element stays in `page.targets` (layout drops it, the AST does not) - that is why the
          selection survives the click and why the list below can bring it back. */}
      {!readonly && (
        <div className="field">
          <button
            className={target.hidden ? '' : 'ghost'}
            onClick={() => onAttr('hidden', target.hidden ? null : 'true')}
            title="hidden：源码里保留，画布上不占位置"
          >
            {target.hidden ? '在画布上显示' : '隐藏这个元素'}
          </button>
        </div>
      )}

      {/* A table is data you can already see; the next thing anyone wants is the picture of it. The
          table stays where it is and the chart cites it, so editing a cell moves the bars. */}
      {target.name === 'table' && !readonly && (
        <div className="field">
          <label>画成图表</label>
          <div className="chart-actions">
            <button onClick={() => onChart('bar')}>柱状</button>
            <button onClick={() => onChart('line')}>折线</button>
            <button onClick={() => onChart('pie')}>饼图</button>
          </div>
          <p className="hint">第一列当标签，其余整列是数字的列各画一个系列；表格保留作数据源。</p>
        </div>
      )}

      {/* A chart with numbers of its own is the passive case: say what it is drawing and how to
          change it, otherwise it reads as decoration nobody can edit */}
      {isChart && !boundChart && (
        <p className="note">
          这张图画的是组件自带的演示数据。加 <b>data</b> / <b>labels</b> 属性改写，或者选中一张表格点
          「画成图表」，让它跟着表格变。
        </p>
      )}

      {boundChart && (
        <p className="note">
          数据来自表格 <b>#{String(boundChart).replace(/^#/, '')}</b>，改那张表就会跟着变。
        </p>
      )}

      <div className="field">
        {/* A table's content is its `| 行 |`, not a text run: text written here would land on the
            @table line and never be drawn, so point at the rows instead of offering a dead field */}
        <label>内容</label>
        {target.name === 'table' && (
          <p className="note">表格的内容就是缩进在下面的 | 行 |，在源码里直接改。</p>
        )}
        <textarea
          key={`${target.nodeId}:content:${target.content}`}
          defaultValue={target.content}
          rows={2}
          disabled={readonly}
          onBlur={(e) => {
            if (e.target.value !== target.content) onContent(e.target.value)
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault()
              ;(e.target as HTMLTextAreaElement).blur()
            }
          }}
        />
      </div>

      <div className="field">
        <label>属性</label>
        <div className="attrs">
          {existing.length === 0 && <p className="empty">这一行还没有属性。</p>}
          {existing.map(([key, value]) => (
            <AttrRow
              key={`${target.nodeId}:${key}:${String(value)}`}
              name={key}
              value={value === true ? 'true' : String(value)}
              disabled={readonly}
              onCommit={(next) => onAttr(key, next)}
              onRemove={() => onAttr(key, null)}
            />
          ))}
        </div>
      </div>

      {!readonly && candidateCount > 0 && (
        <div className="field add-attr">
          <label>添加属性</label>
          <div className="add-row">
            <AttrPicker groups={candidateGroups} value={newKey} onChange={setNewKey} />
            <input value={newValue} placeholder="值" onChange={(e) => setNewValue(e.target.value)} spellCheck={false} />
          </div>
          <button
            className="wide"
            disabled={!newKey}
            onClick={() => {
              if (!newKey) return
              // Still the raw key: the mapping is presentation only
              onAttr(newKey, newValue || 'true')
              setNewKey('')
              setNewValue('')
            }}
          >
            添加
          </button>
        </div>
      )}

      <div className="field">
        <label>层级</label>
        <div className="meta-grid">
          <span>父节点</span>
          <b>{target.parentId === page.id ? '页面根' : target.parentId}</b>
          <span>序号</span>
          <b>
            {target.index + 1} / {target.siblingLines.length}
          </b>
          <span>可重排</span>
          <b>{target.reorderable ? '是' : '否'}</b>
        </div>
      </div>

      {!readonly && defineRange && (
        <div className="field define">
          <label>转为组件</label>
          <p className="note">
            把选中的 {defineRange.to - defineRange.from + 1} 行源码提成一个可复用的 @define 组件，原地留下调用。
          </p>
          <input
            value={defineName}
            placeholder="feature-card"
            spellCheck={false}
            onChange={(e) => setDefineName(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && defineName.trim()) {
                onDefine(defineName.trim())
                setDefineName('')
              }
            }}
          />
          <button
            className="wide"
            disabled={!defineName.trim()}
            onClick={() => {
              onDefine(defineName.trim())
              setDefineName('')
            }}
          >
            创建组件
          </button>
        </div>
      )}

      <HiddenList page={page} readonly={readonly} onJumpLine={onJumpLine} onUnhide={onUnhide} />
    </aside>
  )
}