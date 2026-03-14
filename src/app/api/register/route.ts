import { NextRequest, NextResponse } from 'next/server';
import { db, ensureCodesInitialized, isValidCode, ADMIN_CODE } from '@/lib/db';

export async function POST(request: NextRequest) {
  try {
    // Initialiser les codes si nécessaire
    await ensureCodesInitialized();

    const body = await request.json();
    const { nom, prenom, code } = body;

    console.log('📝 Tentative de connexion:', { nom, prenom, code });

    if (!nom || !prenom || !code) {
      return NextResponse.json(
        { success: false, message: 'Tous les champs sont obligatoires.' },
        { status: 400 }
      );
    }

    const codeUpper = code.trim().toUpperCase();
    const nomTrim = nom.trim();
    const prenomTrim = prenom.trim();

    // Vérifier si le code est valide
    if (!isValidCode(codeUpper)) {
      return NextResponse.json(
        { success: false, message: 'Code de formation invalide. Ce code n\'existe pas dans notre système.' },
        { status: 400 }
      );
    }

    // Cas spécial pour l'admin
    if (codeUpper === ADMIN_CODE) {
      // Accepter ADF/Géraud OU les identifiants que l'utilisateur a choisis
      const isAdminCredentials = 
        (nomTrim.toUpperCase() === 'ADF' && prenomTrim.toLowerCase() === 'géraud') ||
        (nomTrim.toUpperCase() === 'ADF' && prenomTrim.toLowerCase() === 'geraud');

      if (isAdminCredentials) {
        let admin = await db.user.findUnique({ where: { code: ADMIN_CODE } });

        if (!admin) {
          admin = await db.user.create({
            data: {
              nom: 'ADF',
              prenom: 'Géraud',
              code: ADMIN_CODE,
              isAdmin: true
            }
          });
        }

        return NextResponse.json({
          success: true,
          message: 'Connexion admin réussie !',
          user: {
            id: admin.id,
            nom: admin.nom,
            prenom: admin.prenom,
            code: admin.code,
            isAdmin: true
          }
        });
      } else {
        return NextResponse.json(
          { success: false, message: 'Code admin détecté. Utilisez Nom: ADF, Prénom: Géraud' },
          { status: 400 }
        );
      }
    }

    // Pour les codes normaux
    const formationCode = await db.formationCode.findUnique({
      where: { code: codeUpper }
    });

    if (formationCode?.isUsed) {
      // Vérifier si un utilisateur existe avec ce code
      const existingUser = await db.user.findUnique({
        where: { code: codeUpper }
      });

      if (existingUser) {
        // Vérifier si le compte est actif
        if (!existingUser.isActive) {
          return NextResponse.json(
            { success: false, message: 'Votre compte a été désactivé. Contactez l\'administrateur.' },
            { status: 403 }
          );
        }

        // Vérifier les identifiants pour reconnexion
        if (existingUser.nom.toLowerCase() === nomTrim.toLowerCase() &&
            existingUser.prenom.toLowerCase() === prenomTrim.toLowerCase()) {
          return NextResponse.json({
            success: true,
            message: 'Reconnexion réussie !',
            user: {
              id: existingUser.id,
              nom: existingUser.nom,
              prenom: existingUser.prenom,
              code: existingUser.code,
              isAdmin: false
            }
          });
        } else {
          return NextResponse.json(
            { success: false, message: 'Ce code a déjà été utilisé. Vérifiez vos identifiants (nom et prénom exacts).' },
            { status: 400 }
          );
        }
      }
    }

    // Créer un nouvel utilisateur
    const user = await db.user.create({
      data: {
        nom: nomTrim,
        prenom: prenomTrim,
        code: codeUpper
      }
    });

    // Marquer le code comme utilisé
    if (formationCode) {
      await db.formationCode.update({
        where: { code: codeUpper },
        data: { isUsed: true, usedBy: `${prenomTrim} ${nomTrim}`, usedAt: new Date() }
      });
    } else {
      await db.formationCode.create({
        data: { code: codeUpper, isUsed: true, usedBy: `${prenomTrim} ${nomTrim}`, usedAt: new Date() }
      });
    }

    console.log('✅ Nouvel utilisateur créé:', user);

    return NextResponse.json({
      success: true,
      message: 'Inscription réussie !',
      user: {
        id: user.id,
        nom: user.nom,
        prenom: user.prenom,
        code: user.code,
        isAdmin: false
      }
    });

  } catch (error) {
    console.error('❌ Erreur:', error);
    return NextResponse.json(
      { success: false, message: 'Une erreur est survenue. Détails: ' + String(error) },
      { status: 500 }
    );
  }
}
