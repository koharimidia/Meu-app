# NFS-e Nacional — busca automática com certificado A1 (próxima etapa)

Hoje o app importa as notas pelo **XML** baixado no Emissor Nacional (botão
"Importar XML (gov.br)" na aba de Notas; leitor em `src/lib/nfseXml.ts`).

Para o app buscar as notas **sozinho**, a única via oficial é a API do
**ADN (Ambiente de Dados Nacional)** para contribuintes, que exige conexão
mTLS com certificado ICP-Brasil **e-CNPJ A1** (arquivo `.pfx`) do próprio CNPJ.

## O que muda quando houver o certificado

1. **Segredos na Vercel** (nunca no código nem no navegador):
   - `NFSE_CERT_PFX_BASE64` — o `.pfx` em base64
   - `NFSE_CERT_PASSWORD` — senha do `.pfx`
   - `NFSE_CNPJ` — CNPJ do MEI
   - `SUPABASE_SERVICE_ROLE_KEY` — para a função gravar no banco
2. **Função `api/nfse/sync.ts`** (Node, roda na Vercel):
   - abre conexão HTTPS com o certificado (`https.Agent({ pfx, passphrase })`)
   - chama `GET https://adn.nfse.gov.br/contribuintes/DFe/{ultimoNSU}` em laço
     até não haver mais documentos
   - cada documento vem compactado (GZip + Base64): descompacta e passa o XML
     pelo mesmo leitor `parseNfseXml` usado hoje
   - grava em `invoices` (upsert pelo id `nfse-{chave}`), marca canceladas
   - guarda o último NSU numa tabela `nfse_sync_state`
3. **Agendamento diário** (Vercel Schedules) chamando `api/nfse/sync`,
   e um botão "Sincronizar agora" na aba de Notas.
4. **Notas recebidas** (onde o CNPJ é tomador) chegam pela mesma API e podem
   virar despesas em Finanças.

## Antes de implementar, conferir
- Manual oficial atual: "Manual dos Contribuintes – APIs ADN" em gov.br/nfse
  (há menção a uma versão 1.1 de 11/2026).
- Testar primeiro no ambiente de produção restrita
  (`adn.producaorestrita.nfse.gov.br`).
