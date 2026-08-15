process.umask(0o077);
require('dotenv').config({ quiet: true });
const { sendDiagnosticEmail, smtpTransportOptions, verifySmtpConnection } = require('../utils/email');

async function main() {
  const destination = String(process.env.EMAIL_TEST_TO || process.env.ADMIN_EMAIL || '').trim();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(destination)) {
    throw new Error('EMAIL_TEST_TO ou ADMIN_EMAIL doit contenir une adresse de contrôle valide.');
  }
  const options = smtpTransportOptions();
  if (!options.host || !options.auth.user || !options.auth.pass || !process.env.MAIL_FROM) {
    throw new Error('Configuration SMTP incomplète : vérifie SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS et MAIL_FROM.');
  }
  await verifySmtpConnection();
  console.log(`OK  connexion et authentification SMTP (${options.host}:${options.port}, TLS ${options.secure ? 'direct' : 'STARTTLS'})`);
  const result = await sendDiagnosticEmail({
    email: destination,
    siteName: process.env.SITE_NAME || 'Alchimie',
  });
  console.log(`OK  e-mail de contrôle accepté par le SMTP (${result.accepted} destinataire, identifiant ${result.messageId || 'non fourni'})`);
  console.log('À vérifier dans la boîte de réception : arrivée du message, classement spam et alignement SPF/DKIM/DMARC du domaine expéditeur.');
}

main().catch((error) => {
  console.error(`KO  contrôle SMTP : ${error.message}`);
  process.exitCode = 1;
});
