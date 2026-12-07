migrate(
  (app) => {
    // Ponto 3: criar índices nos campos razao_social e contato da coleção clientes
    const clientes = app.findCollectionByNameOrId('clientes')
    clientes.addIndex('idx_clientes_razao_social', false, 'razao_social', '')
    clientes.addIndex('idx_clientes_contato', false, 'contato', '')
    app.save(clientes)

    // Ponto 4: criar índice no campo proposta da coleção comissoes
    const comissoes = app.findCollectionByNameOrId('comissoes')
    comissoes.addIndex('idx_comissoes_proposta', false, 'proposta', '')
    app.save(comissoes)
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
