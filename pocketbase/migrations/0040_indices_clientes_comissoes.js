/// <reference path="../pb_data/types.d.ts" />

migrate(
  (app) => {
    // Ponto 3: índices nos campos razao_social e contato da coleção clientes
    const clientes = app.findCollectionByNameOrId('clientes')
    const clientIndexes = clientes.indexes || []
    let hasRazao = false
    let hasContato = false
    for (let i = 0; i < clientIndexes.length; i++) {
      const idx = clientIndexes[i]
      if (idx.indexOf('razao_social') !== -1) hasRazao = true
      if (idx.indexOf('contato') !== -1) hasContato = true
    }
    let saveClientes = false
    if (!hasRazao) {
      clientes.addIndex('idx_clientes_razao_social', false, 'razao_social', '')
      saveClientes = true
    }
    if (!hasContato) {
      clientes.addIndex('idx_clientes_contato', false, 'contato', '')
      saveClientes = true
    }
    if (saveClientes) {
      app.save(clientes)
    }

    // Ponto 4: índice no campo proposta da coleção comissoes
    const comissoes = app.findCollectionByNameOrId('comissoes')
    const comissoesIndexes = comissoes.indexes || []
    let hasProposta = false
    for (let j = 0; j < comissoesIndexes.length; j++) {
      if (comissoesIndexes[j].indexOf('proposta') !== -1) hasProposta = true
    }
    if (!hasProposta) {
      comissoes.addIndex('idx_comissoes_proposta', false, 'proposta', '')
      app.save(comissoes)
    }
  },
  (app) => {
    try {
      const clientes = app.findCollectionByNameOrId('clientes')
      clientes.removeIndex('idx_clientes_razao_social')
      clientes.removeIndex('idx_clientes_contato')
      app.save(clientes)
    } catch (_) {}

    try {
      const comissoes = app.findCollectionByNameOrId('comissoes')
      comissoes.removeIndex('idx_comissoes_proposta')
      app.save(comissoes)
    } catch (_) {}
  },
)
