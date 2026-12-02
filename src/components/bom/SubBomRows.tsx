import { useMemo } from 'react'
import { Link } from 'react-router-dom'
import { labelTipoItem } from '@/types/erp'
import {
  montarArvore,
  calcularCustoUnitario,
  type ContextoCustoBoms,
  type TreeNode,
} from '@/utils/bomTree'
import { ordenarIrmaosPorGrupo } from '@/utils/bomOrdenacao'
import { formatBRL } from '@/utils/formatters'
import { Badge } from '@/components/ui/badge'
import { ChevronDown, ChevronRight, ExternalLink, ListTree } from 'lucide-react'

/** Cor do badge por tipo de item (compartilhada com a árvore principal). */
export const corTipoItem = (tipo?: string) => {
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

/** Normaliza um código para comparação de SKU (caixa alta, sem espaços). */
export const skuDe = (codigo?: string) => (codigo || '').trim().toUpperCase()

/** Cadeia de SKUs visitados + o novo sku (proteção contra ciclos). */
export const novaCadeia = (cadeia: Set<string>, sku: string): Set<string> => {
  const next = new Set(cadeia)
  next.add(sku)
  return next
}

interface SubBomRowsProps {
  /** SKU do sub-BOM a expandir. */
  sku: string
  contextoCusto: ContextoCustoBoms
  /** Profundidade visual da linha de referência (sub-lista desce 1 nível). */
  baseDepth: number
  /** SKUs já visitados na cadeia atual (inclui todos os ancestrais). */
  cadeia: Set<string>
  /** Chaves de expansão de sub-BOMs (compartilhada com a árvore principal). */
  expandedSub: Set<string>
  toggleSub: (key: string) => void
  /** Prefixo de ocorrência para chaves únicas de nós aninhados. */
  prefixo: string
}

/**
 * Linhas da lista de materiais de um sub-BOM, expandidas DENTRO da árvore do
 * produto final — SOMENTE LEITURA (conferência/ análise): não grava nada,
 * não duplica itens, não permite edição inline. Suporta aninhamento de
 * múltiplos níveis (sub-BOM dentro de sub-BOM) com proteção contra ciclos:
 * um SKU já presente na cadeia de ancestrais não é re-expandido.
 *
 * Os custos usam o MESMO contexto (calcularCustoUnitario + memo custoPorSku)
 * que produz o valor do badge — sempre batem com o custo consolidado.
 */
export default function SubBomRows({
  sku,
  contextoCusto,
  baseDepth,
  cadeia,
  expandedSub,
  toggleSub,
  prefixo,
}: SubBomRowsProps) {
  const arvore = useMemo(() => {
    const bom = contextoCusto.bomPorSku.get(sku) ?? null
    const items = contextoCusto.itensPorSku.get(sku) || []
    return montarArvore(bom, items)
  }, [sku, contextoCusto])

  const bomSub = contextoCusto.bomPorSku.get(sku)
  // Mesma ordenação de exibição da árvore principal (grupo + sequencial), só na tela
  const filhos = useMemo(() => ordenarIrmaosPorGrupo(arvore.root.children), [arvore.root])

  return (
    <div>
      {/* Cabeçalho do bloco expandido */}
      <div
        className="flex items-center gap-2 px-3 py-1 border-b border-sky-500/20 bg-sky-500/[0.06] text-[11px] text-sky-700 dark:text-sky-400"
        style={{ paddingLeft: `${12 + baseDepth * 24}px` }}
      >
        <ListTree className="h-3.5 w-3.5 shrink-0" />
        <span className="font-semibold">
          Sub-BOM {sku}
          {bomSub?.nome ? ` — ${bomSub.nome}` : ''}
        </span>
        <span className="text-muted-foreground">
          · lista de materiais (conferência — somente leitura)
        </span>
      </div>

      {filhos.length === 0 ? (
        <div
          className="px-3 py-2 text-xs text-muted-foreground border-b border-border/40 bg-sky-500/[0.03]"
          style={{ paddingLeft: `${12 + (baseDepth + 1) * 24}px` }}
        >
          Sub-BOM sem itens cadastrados.
        </div>
      ) : (
        filhos.map(renderLinha)
      )}
    </div>
  )

  function renderLinha(node: TreeNode) {
    const { item, depth } = node
    const skuFilho = skuDe(item.codigo)
    const ehRefFilho =
      !!skuFilho && contextoCusto.itensPorSku.has(skuFilho) && !cadeia.has(skuFilho)
    const chave = `${prefixo}${item.id}`
    const aberto = expandedSub.has(chave)
    // Mesma resolvedora do custo consolidado (memo custoPorSku): o valor exibido
    // bate com o custo do badge da referência.
    const custoUnit = calcularCustoUnitario(node, contextoCusto, new Set(cadeia))
    const qtd = Number(item.quantidade) || 0
    const fabricado = item.item_tipo !== 'componente_terceiros'
    const subBomFilhoId = ehRefFilho ? contextoCusto.bomPorSku.get(skuFilho)?.id : undefined

    return (
      <div key={item.id}>
        <div
          className="flex items-center gap-2 px-3 py-1.5 border-b border-border/40 text-xs bg-sky-500/[0.03] hover:bg-sky-500/[0.07]"
          style={{ paddingLeft: `${12 + (baseDepth + depth) * 24}px` }}
        >
          {/* Expandir/recolher sub-BOM aninhado */}
          <button
            type="button"
            onClick={() => ehRefFilho && toggleSub(chave)}
            aria-label={
              ehRefFilho
                ? aberto
                  ? `Recolher sub-BOM ${skuFilho}`
                  : `Expandir sub-BOM ${skuFilho}`
                : undefined
            }
            title={ehRefFilho ? (aberto ? 'Recolher sub-BOM' : 'Expandir sub-BOM') : ''}
            disabled={!ehRefFilho}
            tabIndex={ehRefFilho ? 0 : -1}
            className={`h-5 w-5 flex items-center justify-center rounded shrink-0 ${
              ehRefFilho ? 'text-sky-600 dark:text-sky-400 hover:bg-muted' : 'opacity-0'
            }`}
          >
            {aberto ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
          </button>

          <Badge
            variant="outline"
            className={`text-[10px] whitespace-nowrap shrink-0 ${corTipoItem(item.item_tipo)}`}
          >
            {labelTipoItem(item.item_tipo)}
          </Badge>
          {ehRefFilho && (
            <Badge
              variant="outline"
              className="text-[10px] whitespace-nowrap shrink-0 bg-sky-500/10 text-sky-700 dark:text-sky-400 border-sky-500/30"
            >
              sub-BOM
            </Badge>
          )}

          <span className="font-mono text-[11px] font-semibold text-primary w-28 shrink-0 truncate">
            {item.codigo}
          </span>
          <span className="flex-1 min-w-0 truncate text-foreground" title={item.descricao}>
            {item.descricao}
          </span>

          <span className="w-20 shrink-0 text-center font-mono">{qtd}</span>

          <span
            className={`w-28 shrink-0 text-right font-mono ${
              fabricado ? 'text-muted-foreground italic' : ''
            }`}
            title={fabricado ? 'Calculado pela lista do sub-BOM / filhos' : ''}
          >
            {formatBRL(custoUnit)}
          </span>

          <span className="w-28 shrink-0 text-right font-mono font-semibold text-emerald-700 dark:text-emerald-400">
            {formatBRL(qtd * custoUnit)}
          </span>

          <span className="w-16 shrink-0 flex items-center justify-end">
            {ehRefFilho && subBomFilhoId && (
              <Link
                to={`/boms/${subBomFilhoId}`}
                title="Abrir editor do sub-BOM"
                aria-label={`Abrir editor do sub-BOM ${skuFilho}`}
                className="p-0.5 text-sky-600 dark:text-sky-400 hover:text-sky-700 dark:hover:text-sky-300"
              >
                <ExternalLink className="h-3.5 w-3.5" />
              </Link>
            )}
          </span>
        </div>

        {/* Sub-BOM aninhado: recursão, com o SKU entrou na cadeia de ciclos */}
        {ehRefFilho && aberto && (
          <SubBomRows
            sku={skuFilho}
            contextoCusto={contextoCusto}
            baseDepth={baseDepth + depth}
            cadeia={novaCadeia(cadeia, skuFilho)}
            expandedSub={expandedSub}
            toggleSub={toggleSub}
            prefixo={`${chave}/`}
          />
        )}
      </div>
    )
  }
}
