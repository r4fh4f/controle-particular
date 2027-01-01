/* ---------- saída só de leitura para o app de finanças da casa ----------
   Entrega apenas o que foi pago em DINHEIRO: dia, valor em centavos e um identificador embaralhado.
   Nunca paciente, exame, médico nem outra forma de pagamento (cartão e Pix contam pelo banco).
   O identificador vem do atendimento, e não do pagamento: editar recria os pagamentos com outro id.
   A chave fica fora do código. O banco guarda só o resumo dela (settings → casa_chave); sem ele, 404. */
const crypto = require('crypto');
const resumo = s => crypto.createHash('sha256').update(String(s)).digest('hex');

module.exports = function casa(app, db, getSetting) {
  const dinheiro = db.prepare(`
    WITH ativos AS (SELECT COALESCE(atendimento, id) k, MIN(data) dia,
        SUM(CASE WHEN pagamento = 'dinheiro' THEN valor ELSE 0 END) antigo
      FROM entries WHERE deleted_at IS NULL GROUP BY k),
    pagos AS (SELECT atendimento k, SUM(CASE WHEN forma = 'dinheiro' THEN valor ELSE 0 END) valor
      FROM pagamentos WHERE deleted_at IS NULL GROUP BY atendimento)
    SELECT a.k, a.dia, COALESCE(p.valor, a.antigo) valor
      FROM ativos a LEFT JOIN pagos p ON p.k = a.k
     WHERE a.dia >= ? AND COALESCE(p.valor, a.antigo) > 0 ORDER BY a.dia, a.k`);

  app.get('/api/casa/dinheiro', (req, res) => {
    const certa = getSetting('casa_chave', null), dada = resumo(req.get('X-Casa-Chave') || '');
    if (typeof certa !== 'string' || certa.length !== 64 || !crypto.timingSafeEqual(Buffer.from(dada), Buffer.from(certa)))
      return res.status(404).json({ error: 'não encontrado' });
    const desde = String(req.query.desde || '');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(desde)) return res.status(400).json({ error: 'data inválida' });
    res.setHeader('Cache-Control', 'no-store');
    res.json({ dinheiro: dinheiro.all(desde).map(r => ({ id: resumo('casa:' + r.k).slice(0, 32), dia: r.dia, centavos: Math.round(r.valor * 100) })) });
  });
};
