import { useMemo, useState } from 'react'
import { bomsService } from '@/services/boms'
import type { ProdutoTabelaRow } from '@/pages/TabelaPrecos'
import type { OrigemPrecoTabela } from '@/types/erp'
import { formatBRL } from '@/utils/formatters'
import { calcularMarkupDivisor, montarPercentuais } from '@/utils/pricing'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Checkbox } from '@/components/ui/checkbox'
import { Label } from '@/components/ui/label'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
  DialogDescription,
} from '@/components/ui/dialog'
import { ScrollArea } from '@/components/ui/scroll-area'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { Calculator, TriangleAlert, CheckCircle2, Loader2 } from 'lucide-react'
import { toast } from 'sonner'

interface RecalcularPrecosDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** Linhas JÁ FILTRADAS da tabela (busca/filtros aplicados) — o admin vê exatamente o que está na tela. */
  rows: ProdutoTabelaRow[]
  /** Mapa de parâmetros (chave -> valor_percentual) para o markup divisor. */
  pMap: Record<string, number>
  /** Roda após a gravação (ex.: loadData da tela). */
  onConcluido: () => void
}

interface LinhaPreview {
  bomId: string
  sku: string
  nome: string
  origem: OrigemPrecoTabela
  precoAtual: number
  precoNovo: number
  delta: number
}

/**
 * Recálculo em lote do Preço Final da Tabela (EXCLUSIVO de admin).
 *
 * Fluxo: seleção -> PREVIEW (custo vivo + markup divisor existente, fórmula
 * INTOCADA) -> gravação EM SÉRIE ao confirmar (um update por vez, sem
 * Promise.all — rajada estoura o rate limit 429 do backend).
 *
 * Regra do dono do ERP: itens de origem "manual" e "sobrepreço" NUNCA mudam
 * sem ciência dele — aparecem sinalizados com badge de aviso e vêm
 * DESMARCADOS por padrão (o admin precisa marcar manualmente). "calculado" e
 * "preco_direto" podem vir pré-marcados.
 */
export default function RecalcularPrecosDialog({
  open,
  onOpenChange,
  rows,
  pMap,
  onConcluido,
}: RecalcularPrecosDialogProps) {
  const [selecionados, setSelecionados] = useState<Record<string, boolean>>({})
  const [isGravando, setIsGravando] = useState(false)
  const [resultado, setResultado] = useState<{ ok: number; erros: number } | null>(null)

  // Reset da seleção a cada abertura: "calculado"/"preco_direto" pré-marcados;
  // "manual"/"sobrepreco" desmarcados e sinalizados (regra: sem ciência, não mexe).
  const chaveAbertura = open ? 'aberto' : 'fechado'
  const [ultimaAbertura, setUltimaAbertura] = useState('')
  if (open && ultimaAbertura !== chaveAbertura) {
    setUltimaAbertura(chaveAbertura)
    setResultado(null)
    const inicial: Record<string, boolean> = {}
    rows.forEach((r) => {
      inicial[r.bom.id] =
        !r.precoDireto && (r.origem === 'calculado' || r.origem === 'preco_direto')
    })
    setSelecionados(inicial)
  }

  /** Preview do novo preço pela MESMA fórmula da tela (markup divisor). */
  const previewDe = (row: ProdutoTabelaRow): number => {
    if (row.precoDireto) return Number(row.bom.preco_venda) || 0
    const percentuais = montarPercentuais(pMap, {
      overhead: row.bom.overhead_percentual,
      margem: row.bom.margem_percentual,
    })
    return calcularMarkupDivisor(row.custoConsolidado, percentuais).precoVenda
  }

  const linhas: LinhaPreview[] = useMemo(
    () =>
      rows.map((r) => {
        const precoNovo = previewDe(r)
        return {
          bomId: r.bom.id,
          sku: r.sku,
          nome: r.nome,
          origem: r.origem,
          precoAtual: r.precoFinal,
          precoNovo,
          delta: precoNovo - r.precoFinal,
        }
      }),
    // previewDe depende só de pMap e do custo vivo já consolidado nas rows
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [rows, pMap],
  )

  const idsSelecionados = linhas.filter((l) => selecionados[l.bomId])
  const todosComBom = linhas.filter((l) => l.origem !== 'preco_direto')
  const todosMarcados = todosComBom.length > 0 && todosComBom.every((l) => selecionados[l.bomId])
  const algumMarcado = idsSelecionados.length > 0

  const toggleTodos = (marcar: boolean) => {
    const prox: Record<string, boolean> = { ...selecionados }
    linhas.forEach((l) => {
      prox[l.bomId] = marcar
    })
    setSelecionados(prox)
  }

  const handleConfirmar = async () => {
    if (!algumMarcado || isGravando) return
    setIsGravando(true)
    setResultado(null)
    let ok = 0
    let erros = 0
    // Gravação EM SÉRIE: um update por vez (nunca Promise.all — 429).
    for (const linha of idsSelecionados) {
      try {
        await bomsService.update(linha.bomId, {
          preco_final_tabela: Number(linha.precoNovo.toFixed(4)),
          preco_venda: Number(linha.precoNovo.toFixed(4)),
        })
        ok++
      } catch (err) {
        console.error('Erro ao recalcular preço do BOM:', linha.sku, err)
        erros++
      }
    }
    setResultado({ ok, erros })
    setIsGravando(false)
    if (ok > 0) {
      toast.success(
        `Preços recalculados: ${ok} produto(s) atualizado(s)` +
          (erros ? `, ${erros} falha(s)` : ''),
      )
      onConcluido()
    } else if (erros > 0) {
      toast.error(`Falha ao gravar ${erros} produto(s). Nenhum preço alterado com sucesso.`)
    }
  }

  const marcaDe = (origem: OrigemPrecoTabela) => {
    if (origem === 'manual')
      return (
        <Badge
          variant="outline"
          className="text-[10px] border-emerald-400 text-emerald-700 bg-emerald-50 dark:bg-emerald-950/40 dark:text-emerald-300"
        >
          Manual — não alterado sem ciência
        </Badge>
      )
    if (origem === 'sobrepreco')
      return (
        <Badge
          variant="outline"
          className="text-[10px] border-purple-400 text-purple-700 bg-purple-50 dark:bg-purple-950/40 dark:text-purple-300"
        >
          Sobrepreço — não alterado sem ciência
        </Badge>
      )
    return null
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-3xl">
        <DialogHeader>
          <div className="flex items-center gap-2">
            <Calculator className="h-5 w-5 text-primary" />
            <DialogTitle>Recalcular Preços em Lote</DialogTitle>
          </div>
          <DialogDescription>
            Reaplica a fórmula oficial do Markup Divisor (Custo Consolidado ÷ (1 − Σ%)) com o custo{' '}
            <strong>atual</strong> dos componentes de terceiros. O preview NÃO grava nada — só após
            a confirmação. Itens de origem Manual ou Sobrepreço vêm desmarcados por padrão: só
            entram se você marcá-los.
          </DialogDescription>
        </DialogHeader>

        {resultado && (
          <Alert variant={resultado.erros > 0 ? 'destructive' : 'default'}>
            <CheckCircle2 className="h-4 w-4" />
            <AlertTitle>
              {resultado.ok} preço(s) gravado(s)
              {resultado.erros > 0 ? ` — ${resultado.erros} falha(s)` : ''}.
            </AlertTitle>
            <AlertDescription>
              Feche o diálogo e use Atualizar para revisar a tabela com os novos valores.
            </AlertDescription>
          </Alert>
        )}

        <div className="flex items-center justify-between gap-2">
          <span className="text-xs text-muted-foreground">
            {idsSelecionados.length} de {linhas.length} produto(s) selecionado(s)
          </span>
          <div className="flex items-center gap-1">
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="text-xs h-8"
              onClick={() => toggleTodos(true)}
            >
              Marcar todos
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="text-xs h-8"
              onClick={() => toggleTodos(false)}
            >
              Desmarcar todos
            </Button>
          </div>
        </div>

        <ScrollArea className="max-h-[50vh] border border-border rounded-lg">
          <Table>
            <TableHeader>
              <TableRow className="bg-muted/20">
                <TableHead className="w-10 font-semibold">Incluir</TableHead>
                <TableHead className="font-semibold">Produto</TableHead>
                <TableHead className="font-semibold">Origem</TableHead>
                <TableHead className="text-right font-semibold">Preço Atual</TableHead>
                <TableHead className="text-right font-semibold">Novo Preço</TableHead>
                <TableHead className="text-right font-semibold">Delta</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {linhas.map((l) => {
                const restrito = l.origem === 'manual' || l.origem === 'sobrepreco'
                return (
                  <TableRow key={l.bomId} className="hover:bg-muted/30">
                    <TableCell>
                      <Checkbox
                        id={`recalc-${l.bomId}`}
                        checked={Boolean(selecionados[l.bomId])}
                        onCheckedChange={(v) =>
                          setSelecionados((prev) => ({ ...prev, [l.bomId]: v === true }))
                        }
                        aria-label={`Incluir ${l.sku} no recálculo`}
                      />
                    </TableCell>
                    <TableCell>
                      <Label
                        htmlFor={`recalc-${l.bomId}`}
                        className="font-normal cursor-pointer space-y-0.5"
                      >
                        <span className="font-mono text-xs font-bold text-primary block">
                          {l.sku}
                        </span>
                        <span className="text-sm block">{l.nome}</span>
                      </Label>
                    </TableCell>
                    <TableCell>
                      {restrito ? (
                        <span className="flex items-center gap-1.5 flex-wrap">
                          <TriangleAlert className="h-3.5 w-3.5 text-amber-600" />
                          {marcaDe(l.origem)}
                        </span>
                      ) : (
                        <span className="text-xs text-muted-foreground">
                          {l.origem === 'preco_direto' ? 'Preço Direto' : 'Calculado'}
                        </span>
                      )}
                    </TableCell>
                    <TableCell className="text-right font-mono text-sm">
                      {formatBRL(l.precoAtual)}
                    </TableCell>
                    <TableCell className="text-right font-mono text-sm font-semibold">
                      {formatBRL(l.precoNovo)}
                    </TableCell>
                    <TableCell
                      className={`text-right font-mono text-xs ${
                        l.delta > 0
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : l.delta < 0
                            ? 'text-rose-600 dark:text-rose-400'
                            : 'text-muted-foreground'
                      }`}
                    >
                      {l.delta === 0 ? '—' : `${l.delta > 0 ? '+' : ''}${formatBRL(l.delta)}`}
                    </TableCell>
                  </TableRow>
                )
              })}
            </TableBody>
          </Table>
        </ScrollArea>

        <DialogFooter className="pt-2">
          <Button
            type="button"
            variant="outline"
            onClick={() => onOpenChange(false)}
            disabled={isGravando}
          >
            Fechar
          </Button>
          <Button
            onClick={handleConfirmar}
            disabled={!algumMarcado || isGravando}
            className="gap-2"
          >
            {isGravando ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                Gravando em série...
              </>
            ) : (
              <>
                <CheckCircle2 className="h-4 w-4" />
                Confirmar recálculo ({idsSelecionados.length})
              </>
            )}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
