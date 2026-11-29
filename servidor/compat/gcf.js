// @google-cloud/firestore (exportação gerenciada) não existe no plano grátis: o backup roda pelo GitHub Actions.
export const v1 = { FirestoreAdminClient: class { databasePath() { return ''; } async exportDocuments() { throw new Error('Exportação gerenciada indisponível no plano grátis: o backup semanal roda pelo GitHub Actions (backup.yml).'); } } };
