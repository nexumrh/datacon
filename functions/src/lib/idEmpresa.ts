/** ID de identificação da empresa: DC + 8 números (ex.: DC48213907), único, gerado na aprovação e nunca reaproveitado. */
export const ehIdEmpresa = (x: unknown) => /^DC\d{8}$/.test(String(x || ''));
export const normIdEmpresa = (x: unknown) => { const d = String(x || '').toUpperCase().replace(/[^0-9]/g, ''); return d.length === 8 ? `DC${d}` : ''; };
