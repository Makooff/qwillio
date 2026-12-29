import { PrismaClient } from '@prisma/client';
import bcrypt from 'bcryptjs';

const prisma = new PrismaClient();

async function main() {
  console.log('Seeding database...');

  // Aucun mot de passe dans ce fichier: il vient de l'environnement, ou rien n'est créé.
  const email = (process.env.ADMIN_EMAIL || 'admin@qwillio.com').trim().toLowerCase();
  const password = process.env.ADMIN_SEED_PASSWORD || '';
  if (password.length < 10) {
    console.warn('ADMIN_SEED_PASSWORD absent ou trop court (10 caractères min.): aucun compte admin créé.');
  } else {
    const admin = await prisma.user.upsert({
      where: { email },
      update: {},
      create: {
        email,
        passwordHash: await bcrypt.hash(password, 12),
        name: 'Admin Qwillio',
        role: 'admin',
        emailConfirmed: true,
        onboardingCompleted: true,
      },
    });
    console.log(`Admin prêt: ${admin.email} (un compte existant garde son mot de passe)`);
  }

  // Create bot status
  const botStatus = await prisma.botStatus.findFirst();
  if (!botStatus) {
    await prisma.botStatus.create({
      data: {
        isActive: false,
        callsToday: 0,
        callsQuotaDaily: 50,
      },
    });
    console.log('Bot status record created');
  }

  // Create today's analytics
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  await prisma.analyticsDaily.upsert({
    where: { date: today },
    update: {},
    create: { date: today },
  });
  console.log('Daily analytics record created');

  console.log('Seeding complete!');
}

main()
  .catch((e) => {
    console.error('Seed error:', e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
