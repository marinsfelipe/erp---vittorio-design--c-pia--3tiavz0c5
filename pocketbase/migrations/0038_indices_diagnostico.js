/// <reference path="../pb_data/types.d.ts" />

/**
 * Migração 0038 — índices de performance (diagnóstico Skip, itens 3 e 4):
 *   - clientes (contato)      — busca de cliente por nome/contato na rota
 *                               /backend/v1/custom/propostas/{id}/para-cliente
 *   - comissoes (proposta)    — guarda de idempotência do hook comissoes.pb.js
 *
 * Índices não-únicos: col.addIndex(name, unique=false, colunas, where).
 */

migrate(
  (app) => {
    const clientes = app.findCollectionByNameOrId('clientes')
    clientes.addIndex('idx_clientes_contato', false, 'contato', '')
    app.save(clientes)

    const comissoes = app.findCollectionByNameOrId('comissoes')
    comissoes.addIndex('idx_comissoes_proposta', false, 'proposta', '')
    app.save(comissoes)
  },
  (app) => {
    const clientes = app.findCollectionByNameOrId('clientes')
    clientes.removeIndex('idx_clientes_contato')
    app.save(clientes)

    const comissoes = app.findCollectionByNameOrId('comissoes')
    comissoes.removeIndex('idx_comissoes_proposta')
    app.save(comissoes)
  },
)
