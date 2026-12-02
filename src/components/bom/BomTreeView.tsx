import { useMemo, useState } from 'react'
import SubBomRows from '@/components/bom/SubBomRows'
import type { Bom, BomItem } from '@/types/erp'
import { labelTipoItem } from '@/types/erp'
import {
  montarArvore,
  montarContextoCusto,
  calcularCustoUnitario,
  type ContextoCustoBoms,
  type TreeNode,
} from '@/utils/bomTree'
import { ordenarFilhosPorGrupo } from '@/utils/bomOrdenacao'
import { formatBRL } from '@/utils/formatters'
import { Badge } from '@/components/ui/badge'
import { Input } from '@/components/ui/input'
import { Button } from '@/components/ui/button'
import { ChevronDown, ChevronRight, Plus, Trash2 } from 'lucide-react'

const corTipo = (tipo?: string) => {
  switch (tipo) {
    case 'produto_final':
      return 'bg-primary/10 text-primary border-primary/30'
    case 'produto_semi_acabado':
      return 'bg-violet-500/10 text-violet-700 dark:text-violet-400 border-violet-500/30'
    case 'componente_interno':
      return 'bg-amber-500/10 text-amber-700 dark:text-amber-400 border-amber-500/30'
    default:
      return 'bg-muted text-muted-foreground border-border'
  }
}

const aceitaFilhos = (tipo?: string) => tipo !== 'componente_terceiros'

interface BomTreeViewProps {
  bom: Bom
  items: BomItem[]
  /** Controla quais nós estão expandidos (opcional, para persistir entre renders). */
  expanded?: Set<string>
  onExpandedChange?: (next: Set<string>) => void
  onQuantidadeChange?: (id: string, qtd: number) => void
  onCustoChange?: (id: string, custo: number) => void
  onAddChild?: (node: TreeNode) => void
  onRemove?: (node: TreeNode) => void
  /** Contexto de custo aninhado (todos os BOMs) — resolve referências de sub-BOM. */
  contextoCusto?: ContextoCustoBoms
}

/**
 * Árvore multi-nível do BOM: indentada por nível, expansível/recolhível,
 * com tipo, código, descrição, quantidade, custo unitário (calculado por
 * rolagem para itens fabricados) e custo total de cada item. Itens cujo
 * código é raiz de outro BOM (sub-BOM) mostram um chevron próprio que
 * expande a SUB-LISTA daquele BOM dentro da árvore (somente leitura,
 * recursivo em múltiplos níveis, aninhamento com proteção de ciclo).
 *
 * ORDENAÇÃO DE EXIBIÇÃO (via ordenarFilhosPorGrupo, util bomOrdenacao):
 * semi-acabados + KIT primeiro (numérico pelo sequencial do código),
 * componentes internos em seguida (mesma lógica), componentes de terceiros
 * por último (alfabético/numérico) — só na tela, sem tocar em gravação,
 * cálculo de custo ou fórmula de markup.
 */
export default function BomTreeView({
  bom,
  items,
  expanded: expandedProp,
  onExpandedChange,
  onQuantidadeChange,
  onCustoChange,
  onAddChild,
  onRemove,
  contextoCusto,
}: BomTreeViewProps) {
  const [expandedInterno, setExpandedInterno] = useState<Set<string>>(new Set())
  const [subBomsAbertos, setSubBomsAbertos] = useState<Set<string>>(new Set())
  const toggleSubBom = (id: string) => {
    const next = new Set(subBomsAbertos)
    if (next.has(id)) next.delete(id)
    else next.add(id)
    setSubBomsAbertos(next)
  }

  const tree = useMemo(() => montarArvore(bom, items), [bom, items])

  // Ordenação de EXIBIÇÃO (semi-acabados → internos → terceiros): nova árvore
  // derivada, sem mutar os dados — custo e gravação continuam idênticos.
  const treeOrdenada = useMemo(() => {
    const bruta = montarArvore(bom, items)
    return ordenarFilhosPorGrupo(bruta.root)
  }, [bom, items])

  const expanded = expandedProp ?? expandedInterno
  const setExpanded = (next: Set<string>) => {
    if (onExpandedChange) onExpandedChange(next)
    else setExpandedInterno(next)
  }

  const toggle = (id: string) => {
    const next = new Set(expanded)
    if (next.has(id)) next.delete(id)
    else next.add(id)
    setExpanded(next)
  }

  const expandirTodos = () => {
    const ids = new Set<string>()
    const walk = (n: TreeNode) => {
      ids.add(n.item.id)
      n.children.forEach(walk)
    }
    walk(treeOrdenada)
    setExpanded(ids)
  }

  const recolherTodos = () => {
    setExpanded(new Set())
    setSubBomsAbertos(new Set())
  }

  const renderNode = (node: TreeNode) => {
    const { item, children, depth } = node
    const temFilhos = children.length > 0
    const aberto = expanded.has(item.id)
    const fabricado = item.item_tipo !== 'componente_terceiros'
    const custoUnit = calcularCustoUnitario(node, contextoCusto)
    const custoTotal = (Number(item.quantidade) || 0) * custoUnit
    const podeEditar = Boolean(onQuantidadeChange || onCustoChange)
    const ehRaiz = depth === 0
    // Sub-BOM: o código é o SKU raiz de outro BOM (referência aninhada) — a
    // árvore mostra o badge "sub-BOM" e o custo vem da sub-lista, não de filhos locais.
    const skuNorm = (item.codigo || '').trim().toUpperCase()
    const ehSubBomRef =
      !!contextoCusto &&
      depth > 0 &&
      !!skuNorm &&
      contextoCusto.itensPorSku.has(skuNorm) &&
      contextoCusto.itensPorSku.get(skuNorm) !== items
    const subAberto = ehSubBomRef && subBomsAbertos.has(item.id)

    return (
      <div key={item.id}>
        <div
          className={`flex items-center gap-2 px-3 py-2 border-b border-border/60 text-sm hover:bg-muted/30 ${
            ehRaiz ? 'bg-primary/[0.04] font-medium' : ''
          }`}
          style={{ paddingLeft: `${12 + depth * 24}px` }}
        >
          {/* Expandir/recolher */}
          <button
            type="button"
            onClick={() => temFilhos && toggle(item.id)}
            className={`h-5 w-5 flex items-center justify-center rounded shrink-0 ${
              temFilhos ? 'text-muted-foreground hover:bg-muted' : 'opacity-0'
            }`}
            title={temFilhos ? (aberto ? 'Recolher' : 'Expandir') : ''}
            disabled={!temFilhos}
          >
            {aberto ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
          </button>

          {/* Tipo */}
          <Badge
            variant="outline"
            className={`text-[10px] whitespace-nowrap shrink-0 ${corTipo(item.item_tipo)}`}
          >
            {labelTipoItem(item.item_tipo)}
          </Badge>
          {ehSubBomRef && (
            <button
              type="button"
              onClick={() => toggleSubBom(item.id)}
              className="rounded focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-500"
              title={
                subAberto
                  ? 'Recolher sub-lista do BOM vinculado'
                  : 'Expandir a lista de materiais do sub-BOM (conferência)'
              }
            >
              <Badge
                variant="outline"
                className="text-[10px] whitespace-nowrap shrink-0 bg-sky-500/10 text-sky-700 dark:text-sky-400 border-sky-500/30 cursor-pointer hover:bg-sky-500/20"
              >
                {subAberto ? '▾ sub-BOM' : '▸ sub-BOM'}
              </Badge>
            </button>
          )}

          {/* Código */}
          <span className="font-mono text-xs font-semibold text-primary w-28 shrink-0 truncate">
            {item.codigo}
          </span>

          {/* Descrição */}
          <span className="flex-1 min-w-0 truncate text-foreground" title={item.descricao}>
            {item.descricao}
          </span>

          {/* Quantidade */}
          <div className="w-20 shrink-0 text-center">
            {podeEditar && !ehRaiz ? (
              <Input
                type="number"
                step="0.01"
                min="0"
                className="h-7 w-20 text-center font-mono text-xs"
                value={item.quantidade}
                onChange={(e) => onQuantidadeChange?.(item.id, parseFloat(e.target.value) || 0)}
              />
            ) : (
              <span className="font-mono text-xs">{item.quantidade}</span>
            )}
          </div>

          {/* Custo unitário */}
          <div className="w-28 shrink-0 text-right">
            {fabricado ? (
              <span
                className="font-mono text-xs text-muted-foreground italic"
                title="Calculado pela soma dos filhos (quantidade × custo unitário)"
              >
                {formatBRL(custoUnit) || '—'}
              </span>
            ) : podeEditar ? (
              <Input
                type="number"
                step="0.01"
                min="0"
                className="h-7 w-28 text-right font-mono text-xs"
                value={item.custo_unitario}
                onChange={(e) => onCustoChange?.(item.id, parseFloat(e.target.value) || 0)}
              />
            ) : (
              <span className="font-mono text-xs">{formatBRL(item.custo_unitario)}</span>
            )}
          </div>

          {/* Custo total */}
          <span className="w-28 shrink-0 text-right font-mono text-xs font-semibold text-emerald-700 dark:text-emerald-400">
            {formatBRL(custoTotal)}
          </span>

          {/* Ações */}
          {(onAddChild || onRemove) && (
            <div className="w-16 shrink-0 flex items-center justify-end gap-0.5">
              {onAddChild && aceitaFilhos(item.item_tipo) && (
                <Button
                  variant="ghost"
                  size="icon"
                  className="h-6 w-6 text-muted-foreground hover:text-primary"
                  onClick={() => onAddChild(node)}
                  title="Adicionar item filho"
                >
                  <Plus className="h-3.5 w-3.5" />
                </Button>
              )}
              {onRemove && !ehRaiz && (
                <Button
                  variant="ghost"
                  size="icon"
                  className="h-6 w-6 text-destructive/70 hover:text-destructive"
                  onClick={() => onRemove(node)}
                  title="Remover item e seus filhos"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </Button>
              )}
            </div>
          )}
        </div>

        {/* Sub-lista do BOM vinculado (expansão somente leitura, com rota de ciclo) */}
        {subAberto && contextoCusto && (
          <SubBomRows
            sku={skuNorm}
            contextoCusto={contextoCusto}
            baseDepth={depth + 1}
            cadeia={new Set([skuNorm])}
            expandedSub={subBomsAbertos}
            toggleSub={toggleSubBom}
            prefixo={`sub-${item.id}/`}
          />
        )}

        {/* Filhos */}
        {temFilhos && aberto && children.map(renderNode)}
      </div>
    )
  }
  return (
    <div>
      <div className="flex items-center gap-3 px-3 py-2 bg-muted/30 border-b border-border text-xs">
        <div className="flex-1 font-semibold text-muted-foreground pl-8">
          Árvore do Produto ({tree.nodes.length} itens)
        </div>
        <div className="w-20 text-center font-semibold text-muted-foreground">Qtd</div>
        <div className="w-28 text-right font-semibold text-muted-foreground">Custo Unit.</div>
        <div className="w-28 text-right font-semibold text-muted-foreground">Custo Total</div>
        {(onAddChild || onRemove) && <div className="w-16" />}
      </div>
      <div className="flex items-center gap-2 px-3 py-1.5 border-b border-border/60 text-xs">
        <Button variant="ghost" size="sm" className="h-6 text-xs" onClick={expandirTodos}>
          Expandir tudo
        </Button>
        <Button variant="ghost" size="sm" className="h-6 text-xs" onClick={recolherTodos}>
          Recolher tudo
        </Button>
      </div>
      {renderNode(treeOrdenada)}
      <div className="flex items-center justify-between px-3 py-2.5 bg-muted/40 text-sm">
        <span className="text-muted-foreground text-xs">
          Custo consolidado = rolagem recursiva de toda a árvore (soma de quantidade × custo
          unitário dos itens comprados)
        </span>
        <span className="font-mono font-bold text-emerald-700 dark:text-emerald-400">
          {formatBRL(
            calcularCustoUnitario(tree.root, contextoCusto, undefined, true) *
              (Number(tree.root.item.quantidade) || 0),
          )}
        </span>
      </div>
    </div>
  )
}
