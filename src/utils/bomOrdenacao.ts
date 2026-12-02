import type { TreeNode } from '@/utils/bomTree'

/**
 * Ordenação de EXIBIÇÃO da lista de materiais (não altera gravação nem custo):
 * 1. Produtos semi-acabados e KIT-montagem interna (têm lista própria,
 *    comportamento de sub-BOM) primeiro — ordem NUMÉRICA pelo sequencial do
 *    código (a última parte numérica: VO.CC.XXX.001.00 < VO.CC.XXX.002.00);
 * 2. Componentes internos em seguida — mesma lógica numérica;
 * 3. Componentes de terceiros por último — alfabética e/ou numérica do código;
 * 4. Tipo desconhecido ou raiz (produto_final): vai para o fim, sem quebrar.
 *
 * A raiz (produto_final) e o produto final nunca são reordenados entre si —
 * quem chama só aplica nos FILHOS de um nó (ou nos filhos da raiz virtual).
 */

/** Grupo de exibição de um item pela sua ordem pedida. */
function grupoDe(item: { item_tipo?: string }): number {
  switch (item.item_tipo) {
    case 'produto_semi_acabado':
    case 'kit_montagem_interna':
      return 0
    case 'componente_interno':
      return 1
    case 'componente_terceiros':
      return 2
    default:
      return 3 // tipo desconhecido / produto_final / legado: fim, sem quebrar
  }
}

/**
 * Extrai o "sequencial" do código para ordenação numérica. Suporta códigos
 * segmentados (VO.CC.XXX.001.00) e simples (ABC-123): pega todos os grupos de
 * dígitos e devolve o último como número, com o restante como desempate.
 * Retorna null quando o código não tem parte numérica.
 */
function sequencialDe(codigo: string): { num: number | null; resto: string } {
  const partes = codigo.match(/\d+/g)
  if (!partes || partes.length === 0) return { num: null, resto: codigo }
  const ultimo = partes[partes.length - 1]
  // Desempate textual = código sem os dígitos do sequencial, para estabilidade
  const resto = codigo.slice(0, codigo.lastIndexOf(ultimo)).trim()
  return { num: parseInt(ultimo, 10), resto }
}

/** Comparador de códigos: numérico pelo sequencial, alfabético como desempate. */
function compararCodigo(a: string, b: string): number {
  const { num: numA, resto: restoA } = sequencialDe(a)
  const { num: numB, resto: restoB } = sequencialDe(b)
  if (numA !== null && numB !== null) {
    if (numA !== numB) return numA - numB
    return restoA.localeCompare(restoB, 'pt-BR', { numeric: true, sensitivity: 'base' })
  }
  // Um tem número e outro não: com número vem antes dentro do grupo
  if (numA !== null) return -1
  if (numB !== null) return 1
  return a.localeCompare(b, 'pt-BR', { numeric: true, sensitivity: 'base' })
}

/**
 * Ordena os FILHOS de um TreeNode no padrão de exibição do editor de BOM.
 * Pura: devolve um NOVO array (nunca muta a árvore nem a ordem dos dados).
 * Recursivo: cada sub-nível é ordenado com o mesmo critério, garantindo a
 * consistência visual em qualquer profundidade.
 */
export function ordenarFilhosPorGrupo(node: TreeNode): TreeNode {
  const filhos = [...node.children].sort((a, b) => {
    const gA = grupoDe(a.item)
    const gB = grupoDe(b.item)
    if (gA !== gB) return gA - gB
    return compararCodigo(a.item.codigo || '', b.item.codigo || '')
  })
  return {
    ...node,
    children: filhos.map(ordenarFilhosPorGrupo),
  }
}

/** Ordena uma LISTA de TreeNodes (irmãos) — usado nas sub-listas (SubBomRows). */
export function ordenarIrmaosPorGrupo(nodes: TreeNode[]): TreeNode[] {
  return [...nodes].sort((a, b) => {
    const gA = grupoDe(a.item)
    const gB = grupoDe(b.item)
    if (gA !== gB) return gA - gB
    return compararCodigo(a.item.codigo || '', b.item.codigo || '')
  })
}
