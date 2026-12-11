migrate(
  (app) => {
    // Cada usuário só altera o próprio cadastro pela API.
    const users = app.findCollectionByNameOrId('_pb_users_auth_')
    users.updateRule = '@request.auth.id = id'
    app.save(users)
  },
  (app) => {
    // Reverte para a regra definida na migração 0005.
    const users = app.findCollectionByNameOrId('_pb_users_auth_')
    users.updateRule =
      "@request.auth.id != '' && (@request.auth.perfil = 'admin' || (id = @request.auth.id && @request.body.perfil:changed = false && @request.body.status:changed = false))"
    app.save(users)
  },
)
