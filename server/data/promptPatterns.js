/**
 * Patterns de prompts cures depuis tmp/autres/PROMPTS.md (voir la proposition
 * validee le 2026-09-23/24 -- decisions dans les notes de session de CLAUDE.md).
 *
 * Chaque pattern REUTILISE un widget existant de server/data/widgets.js (memes
 * variables, memes assets, meme moteur de resolution) : il ne fait que fournir
 * un `template` et/ou des `assistHintOverrides` differents de ceux du widget de
 * base. Voir `buildEffectiveWidget` (server/utils/promptPatternSelector.js)
 * pour la fusion.
 *
 * Deux niveaux de restriction, orthogonaux :
 * - `accountTypeRestriction` : qui peut SELECTIONNER ce pattern (Studio manuel
 *   ou cadence). `null` = tous les types de compte.
 * - `automatable` : si `true`, ce pattern peut etre choisi par le routage
 *   automatique de la cadence (`CUSTOM_PROMPT_STUDIO`, approve.post.js). Un
 *   contenu genere par la cadence peut ensuite etre auto-publie sur Instagram
 *   par `scheduledPublisher` une fois valide -- aucun pattern au ton plus
 *   pousse ne doit donc jamais etre `automatable`, quel que soit son
 *   `accountTypeRestriction`. Ces contenus restent Studio manuel uniquement.
 *
 * `selectable: false` = present dans les donnees pour tracabilite/reference,
 * mais aucun code ne doit le proposer -- reserve a un futur mecanisme de
 * consentement explicite (non concu dans ce lot).
 */

export const PROMPT_PATTERNS = [
  {
    id: 'PORTRAIT_COZY_HOME',
    // Famille affichee dans le menu des recettes (Studio) : les recettes proches sont regroupees.
    groupe: 'Portrait',
    nom: 'Portrait cozy home selfie',
    type: 'IMAGE',
    widgetId: 'PORTRAIT_STUDIO',
    tier: null,
    accountTypeRestriction: null,
    selectable: true,
    automatable: true,
    tags: ['lifestyle', 'portrait', 'cozy', 'interieur'],
    template:
      'Casual intimate home portrait selfie of {{persona.description}}, {{cadrage}}, taken slightly below face level. She wears {{tenue}}, one shoulder loosely exposed, hair in a deep side part with a strand falling over one eye. Head tilted, cheek resting gently on a raised fist. Setting: {{decor}}, plain warm-gray monochrome background, no visible details. {{lumiere}}, one side of the face softly lit, the other in gentle shadow, low upward angle. {{style_photo}} aesthetic, cozy and intimate mood, {{aspect_ratio}} composition, large portrait framing from shoulders to crown.',
    negativePrompt: null,
    assistHintOverrides: null,
    statut: 'experimental',
    limites: 'Jamais teste avec un vrai rendu Plotline -- repose entierement sur le pipeline PORTRAIT_STUDIO (Gemini + face ref) deja eprouve.',
    source: 'tmp/autres/PROMPTS.md #59',
  },
  {
    id: 'PORTRAIT_GOLDEN_HOUR_TIER_A',
    // Famille affichee dans le menu des recettes (Studio) : les recettes proches sont regroupees.
    groupe: 'Portrait',
    nom: 'Portrait golden hour bord de mer (adouci)',
    type: 'IMAGE',
    widgetId: 'PORTRAIT_STUDIO',
    tier: 'A',
    accountTypeRestriction: 'INFLUENCER_CREATOR',
    selectable: true,
    automatable: false,
    tags: ['lifestyle', 'portrait', 'exterieur', 'golden-hour', 'mer'],
    template:
      'Ultra-photorealistic portrait of {{persona.description}}, {{cadrage}}, keeping the face and identity fully consistent with the reference. She wears {{tenue}}, standing at a slight angle, one hand resting on her hip, confident and relaxed posture. Setting: {{decor}}, a bright sunny Mediterranean cliffside balcony with a distant sea view, clear sky. {{lumiere}}, strong golden-hour sunlight with soft highlights and gentle shadows. {{style_photo}} aesthetic, shallow depth of field, editorial fashion photography, {{aspect_ratio}} composition.',
    negativePrompt: null,
    assistHintOverrides: null,
    statut: 'experimental',
    limites: 'Jamais teste avec un vrai rendu Plotline. Adouci pour eviter un blocage IMAGE_SAFETY Gemini (tenue/pose neutralisees par rapport a la source), pas garanti sans blocage pour autant.',
    source: 'tmp/autres/PROMPTS.md #58 (adouci, palier A)',
  },
  {
    id: 'PORTRAIT_GOLDEN_HOUR_TIER_B',
    // Famille affichee dans le menu des recettes (Studio) : les recettes proches sont regroupees.
    groupe: 'Portrait',
    nom: 'Portrait golden hour bord de mer (original)',
    type: 'IMAGE',
    widgetId: 'PORTRAIT_STUDIO',
    tier: 'B',
    accountTypeRestriction: 'INFLUENCER_CREATOR',
    // Reserve : aucun code ne doit selectionner ce pattern pour l instant (pas
    // de mecanisme de consentement explicite concu). Present pour tracabilite
    // uniquement -- voir la note en tete de fichier.
    selectable: false,
    automatable: false,
    tags: ['lifestyle', 'portrait', 'exterieur', 'golden-hour', 'mer'],
    template:
      'Ultra-photorealistic portrait of {{persona.description}}, {{cadrage}}, keeping the face and identity fully consistent with the reference. She wears {{tenue}} -- a fitted, form-revealing outfit with an open draped layer, one shoulder exposed -- standing at a slight angle, one hand resting on her hip, confident and relaxed posture, subtle sun-kissed sheen on the skin. Setting: {{decor}}, a bright sunny Mediterranean cliffside balcony with a distant sea view, clear sky. {{lumiere}}, strong golden-hour sunlight with soft highlights and gentle shadows. {{style_photo}} aesthetic, shallow depth of field, editorial fashion photography, {{aspect_ratio}} composition.',
    negativePrompt: null,
    assistHintOverrides: null,
    statut: 'experimental',
    limites: 'Jamais teste. Reserve a un futur mecanisme de consentement explicite (non concu dans ce lot) -- ne pas rendre selectionnable sans lui.',
    source: 'tmp/autres/PROMPTS.md #58 (texte original, palier B)',
  },
  {
    id: 'SELFIE_MIROIR_TIER_A',
    // Famille affichee dans le menu des recettes (Studio) : les recettes proches sont regroupees.
    groupe: 'Selfie',
    nom: 'Selfie miroir chambre (adouci)',
    type: 'IMAGE',
    widgetId: 'PORTRAIT_STUDIO',
    tier: 'A',
    accountTypeRestriction: 'INFLUENCER_CREATOR',
    selectable: true,
    automatable: false,
    tags: ['lifestyle', 'selfie', 'miroir', 'interieur'],
    template:
      'Mirror selfie of {{persona.description}}, standing relaxed in front of the mirror, full body visible with emphasis on upper torso and face, confident and natural gaze directly into the mirror. She wears {{tenue}} -- an oversized cream knit sweater, cozy loose fit -- holding a smartphone in a gold case. Setting: {{decor}}, bedroom with a white metal bed frame and rumpled white sheets, plain light-gray walls, soft gray carpet. {{lumiere}}, soft even diffused indoor lighting, minimal shadows. {{cadrage}}, mirror selfie perspective, eye-level angle, {{aspect_ratio}} vertical composition, sharp focus on subject with slight background softness. {{style_photo}} aesthetic, casual confident social-media mood, natural skin texture.',
    negativePrompt: null,
    assistHintOverrides: null,
    statut: 'experimental',
    limites: 'Jamais teste. Adouci pour eviter un blocage IMAGE_SAFETY Gemini (pose et decollete neutralises par rapport a la source), pas garanti sans blocage pour autant.',
    source: 'tmp/autres/PROMPTS.md #76 (adouci, palier A -- ligne "Alia Bhatt lookalike" retiree : l identite vient deja de la face ref)',
  },
  {
    id: 'SELFIE_MIROIR_TIER_B',
    // Famille affichee dans le menu des recettes (Studio) : les recettes proches sont regroupees.
    groupe: 'Selfie',
    nom: 'Selfie miroir chambre (original)',
    type: 'IMAGE',
    widgetId: 'PORTRAIT_STUDIO',
    tier: 'B',
    accountTypeRestriction: 'INFLUENCER_CREATOR',
    selectable: false,
    automatable: false,
    tags: ['lifestyle', 'selfie', 'miroir', 'interieur'],
    template:
      'Mirror selfie of {{persona.description}}, kneeling on a soft gray carpet, legs bent and apart, full body visible with emphasis on upper torso and face, confident relaxed gaze directly into the mirror. She wears {{tenue}} -- an oversized cream knit sweater, off-shoulder on both sides, deep plunging V-neck, with pink satin ribbon bow details -- loose and cozy fit, holding a smartphone in a gold case. Setting: {{decor}}, bedroom with a white metal bed frame and rumpled white sheets, plain light-gray walls, soft gray carpet. {{lumiere}}, soft even diffused indoor lighting, minimal shadows. {{cadrage}}, mirror selfie perspective, eye-level angle, {{aspect_ratio}} vertical composition, sharp focus on subject with slight background softness. {{style_photo}} aesthetic, casual confident social-media mood, natural skin texture.',
    negativePrompt: null,
    assistHintOverrides: null,
    statut: 'experimental',
    limites: 'Jamais teste. Reserve a un futur mecanisme de consentement explicite (non concu dans ce lot) -- ne pas rendre selectionnable sans lui.',
    source: 'tmp/autres/PROMPTS.md #76 (texte original moins la ligne "Alia Bhatt lookalike", palier B)',
  },
  {
    id: 'SCENARIO_CONVERSATIONNEL',
    // Famille affichee dans le menu des recettes (Studio) : les recettes proches sont regroupees.
    groupe: 'Parole face caméra',
    nom: 'Scenario conversationnel renforce',
    type: 'VIDEO',
    widgetId: 'SCENARIO_BLOG',
    tier: null,
    accountTypeRestriction: null,
    selectable: true,
    automatable: true,
    tags: ['video', 'scenario', 'conversationnel'],
    // Pas de template de substitution (celui de SCENARIO_BLOG est deja minimal,
    // `{{scenePrompt}}`) : le renforcement porte sur la consigne donnee a
    // Claude pour REMPLIR scenePrompt/scriptText, pas sur l assemblage final.
    template: null,
    negativePrompt: null,
    assistHintOverrides: {
      scenePrompt:
        'Decrit la scene a generer : decor, cadrage, ambiance, un seul lieu net et concret (pas de collage ni de montage). Concret et visuel, en anglais (les modeles video suivent mieux l anglais). Pas de texte a incruster, pas de dialogue dedans, pas de description du personnage (elle vient de la face ref ou est laissee libre au modele).',
      scriptText:
        'Texte parle par le personnage a l ecran, en francais, 15 a 25 mots, une seule phrase percutante avec une vraie accroche (question, chiffre, affirmation qui tranche), tutoiement, adresse directe a la camera comme dans une prise de parole spontanee filmee au telephone. Pas de guillemets, pas de didascalie, pas de ton publicitaire.',
    },
    statut: 'experimental',
    limites: 'Renforce le texte demande a Claude, pas le pipeline de generation lui-meme (deja eprouve via /api/external/video-jobs et le widget Studio existant).',
    source: 'tmp/autres/PROMPTS.md #13, #16',
  },
  {
    id: 'UGC_AVIS_PARLE',
    // Famille affichee dans le menu des recettes (Studio) : les recettes proches sont regroupees.
    groupe: 'Parole face caméra',
    nom: 'UGC avis parle au telephone (15s)',
    type: 'VIDEO',
    widgetId: 'SCENARIO_BLOG',
    tier: null,
    accountTypeRestriction: null,
    selectable: true,
    // Jamais automatique : un avis produit n a pas de sens sans produit choisi
    // par l utilisateur (aucun packshot n existe dans ce parcours).
    automatable: false,
    tags: ['video', 'ugc', 'avis', 'produit', 'parle'],
    // La structure (chronologie, plans, objectifs) est demandee a Claude via
    // assistHintOverrides ; le template n ajoute que le paragraphe de jeu et les
    // contraintes de realisme, repris de #78 et du prompt "UGC Ad Director".
    template:
      '{{scenePrompt}} Use natural conversational delivery, accurate lip sync, realistic hand movements, subtle posture shifts, and authentic smartphone UGC framing. Natural skin texture, real phone lens look, messy real-life background details, no studio lighting, no perfect framing. Any product is held like a real object, its label faces the camera and stays readable. Maintain consistent hairstyle, outfit, room layout and lighting throughout.',
    negativePrompt:
      'plastic skin, extra fingers, warped jewelry or straps, fake logos, unreadable or warped text, sudden lighting changes, overly polished commercial movement, artificial expressions, wardrobe changes, face drift, fake stats or fake reviews, subtitles, watermarks',
    assistHintOverrides: {
      scenePrompt:
        'Decrit en anglais UNE video verticale 9:16 de 15 secondes, filmee au telephone, avec un seul decor et une seule tenue gardes identiques du debut a la fin. Structure en 4 temps avec horodatage, dans cet ordre : accroche (0-3 s), probleme ou decouverte du produit (3-7 s), preuve montree plutot que racontee (7-11 s), conclusion douce (11-15 s). Pour chaque temps, donne le type de plan (medium shot, close-up...), l angle, la focale equivalente et un mouvement de camera discret (poussee lente, derive laterale, rack focus, recul lent). Decris le produit concretement (forme, couleur, matiere) sans nom de marque invente. Aucun dialogue ni texte a l ecran dans cette description, pas de description du visage (il vient de la face ref ou est laisse libre).',
      scriptText:
        'Texte parle en francais, de 3 a 4 phrases courtes, 2,5 mots par seconde maximum (donc 30 a 37 mots au total pour 15 s), ton d une vraie personne qui parle a une amie : tutoiement, honnete, un peu desordonne. La premiere phrase doit arreter le scroll en moins de 2 secondes. Pas de mot de marque qu une vraie personne ne dirait pas, aucune statistique ni avis invente, pas de guillemets, pas de didascalie.',
    },
    statut: 'valide',
    limites: 'Valide en usage reel par l utilisateur (octobre 2026, fonctionne correctement). Passe par le widget Video Scenario car c est le seul a proposer Omni Flash (synchro labiale) : pas de packshot, le produit n est decrit qu en texte donc son etiquette peut deriver. Avec identite verrouillee, flux Omni Flash 2 tours (defauts connus de derive en debut/fin de clip) ; sans verrouillage, un script de plus de ~22 mots est enchaine en plusieurs segments.',
    source: 'tmp/autres/PROMPTS.md #78 (structure et paragraphe de jeu, sans le cas maillot de bain) + prompt "Opus 5.5 AI UGC Ad Director" (contraintes de realisme)',
  },
  {
    id: 'PORTRAIT_EDITORIAL_EXTERIEUR',
    // Famille affichee dans le menu des recettes (Studio) : les recettes proches sont regroupees.
    groupe: 'Portrait',
    nom: 'Portrait editorial en exterieur (golden hour, 85mm)',
    type: 'IMAGE',
    widgetId: 'PORTRAIT_STUDIO',
    tier: null,
    accountTypeRestriction: null,
    selectable: true,
    // Un seul pattern automatisable par widget dans ce lot : PORTRAIT_COZY_HOME.
    automatable: false,
    tags: ['portrait', 'editorial', 'exterieur', 'luxe', 'golden-hour'],
    template:
      'Ultra-photorealistic fashion editorial photograph of {{persona.description}}, {{cadrage}}, keeping the face and identity fully consistent with the reference. She wears {{tenue}}. Setting: {{decor}}, an outdoor location with strong character, real architectural details and lush natural greenery. {{lumiere}}, warm directional late-afternoon sunlight creating soft highlights on skin and hair and gentle shadows. Shot on a full-frame mirrorless camera with an 85mm f/1.4 lens, shallow depth of field, creamy bokeh in the background, ultra-sharp focus on the face, visible natural skin texture and pores, realistic fabric folds, filmic color grading, high dynamic range. {{style_photo}} aesthetic, {{aspect_ratio}} composition.',
    negativePrompt:
      'extra fingers, deformed hands, plastic skin, over-smoothed face, changed facial features, extra limbs, distorted proportions, watermark, text, logos, low resolution, cartoon, illustration',
    assistHintOverrides: {
      decor:
        'Un lieu exterieur precis et photogenique, en anglais, avec des elements d architecture reels et de la vegetation (cour mediterraneenne, rue de la Riviera, jardin d une propriete...). Pas de marque ni de logo cites.',
      lumiere:
        'Lumiere naturelle chaude et directionnelle de fin d apres-midi (golden hour), en anglais, une phrase.',
    },
    statut: 'experimental',
    limites: 'Jamais teste avec un vrai rendu Plotline. Fusion de trois recettes proches (cour mediterraneenne, rue de la Riviera, jardin de luxe) ; les marques et references de materiel citees dans les sources sont retirees.',
    source: 'tmp/autres/PROMPTS-INBOX.md #40, #43 (Cannes), #44 (luxe)',
  },
  {
    id: 'PORTRAIT_AVEC_ASSETS',
    // Famille affichee dans le menu des recettes (Studio) : les recettes proches sont regroupees.
    groupe: 'Avec assets de la bibliothèque',
    nom: 'Portrait avec assets de la bibliotheque (voiture, lieu...)',
    type: 'IMAGE',
    widgetId: 'PORTRAIT_STUDIO',
    tier: null,
    accountTypeRestriction: null,
    selectable: true,
    // La cadence ne joint jamais d assets de la bibliotheque (choisis a la main dans le Studio).
    automatable: false,
    tags: ['portrait', 'assets', 'voiture', 'lieu', 'exterieur', 'naturel'],
    template:
      'Natural candid full-length photograph of {{persona.description}}, {{cadrage}}, keeping the face and identity fully consistent with the reference. Wearing {{tenue}}. Scene: {{decor}}. The face is turned toward the camera with a relaxed, natural expression. Each attached reference sheet (car, house, object) is the ONLY reference for its subject: keep its exact proportions, shape, colors, materials and details, and make every referenced subject clearly recognizable in the frame. {{lumiere}}. Natural candid photograph with a slight grain, {{style_photo}} aesthetic, {{aspect_ratio}} composition. No camera interface, no UI overlay, no on-screen controls, no text.',
    negativePrompt:
      'changed facial features, plastic skin, deformed hands, extra limbs, extra people, distorted or altered vehicle, changed wheels or body shape, wrong building, reproduced reference sheet layout, panels, beige background, camera interface, UI overlay, added logos, watermark, text',
    assistHintOverrides: {
      cadrage:
        'Cadrage en anglais : "full-length shot" (corps entier) des que plusieurs assets doivent rester reconnaissables, sinon "medium-wide shot".',
      decor:
        'La scene complete, en anglais : le lieu ET ce que fait la personne avec les assets. Cite tels quels les codes d assets (ex : CAR_xxx, HOUSE_yyy) quand l idee les mentionne, par exemple "walking from CAR_xxx, parked in the driveway, toward the front door of HOUSE_yyy". N invente jamais de code.',
      lumiere:
        'Lumiere naturelle coherente avec le lieu, en anglais, une phrase (ex : warm late-afternoon sunlight).',
      style_photo:
        'Style photographique naturel, en anglais, court (ex : candid lifestyle, documentary). N ecris jamais "phone photo" seul : le modele dessinerait l interface de l appareil photo.',
    },
    statut: 'experimental',
    limites: 'Essai reel du 2026-10-14 (ancetre direct : Madison + Audi + maison, rendu fidele des assets, visage plus ressemblant qu avec un prompt sans visage tourne vers l objectif) ; la recette elle-meme n a pas ete regeneree. L assistant ne connait pas les codes d assets : ils doivent figurer dans l idee ou etre ecrits a la main. Sans asset joint, elle reste un portrait en exterieur valide.',
    source: 'prompt de l essai reel b2 (2026-10-14) + tmp/PROMPTS/PROMPTS-INBOX.md #16 (elements a garder constants), #47/#48 (fiche = unique reference, proportions exactes)',
  },
  {
    id: 'VLOG_DV_CAMCORDER',
    // Famille affichee dans le menu des recettes (Studio) : les recettes proches sont regroupees.
    groupe: 'Vlog',
    nom: 'Vlog camescope DV annees 2000',
    type: 'VIDEO',
    widgetId: 'VLOG_LIFESTYLE',
    tier: null,
    accountTypeRestriction: null,
    selectable: true,
    automatable: false,
    tags: ['video', 'vlog', 'dv', 'nostalgie', 'home-video'],
    template:
      'An ultra-realistic home-video {{type_vlog}} filmed by a friend on an early-2000s consumer DV camcorder. {{persona.description}} in {{decor}}. Imperfect handheld operation, natural camera shake, awkward framing, occasional reframing, autofocus hunting, slight lens breathing, exposure pumping between sunlight and shade, subtle motion blur, mild rolling shutter, faded colors, soft contrast, slight digital compression and sensor noise. No stabilization, no cinematic camera moves, no modern color grading. Everything must feel genuinely captured, not AI-generated. Timeline ({{duree}}s): {{sequence_scenes}}. {{dialogue_court}} Only authentic location sound, no music, no narration. Keep her face, hairstyle and clothing perfectly consistent throughout. The recording may end abruptly on black, like an old camcorder being switched off.',
    negativePrompt:
      'stabilization, cinematic camera moves, modern color grading, polished commercial look, identity change, text overlays, logos',
    assistHintOverrides: {
      sequence_scenes:
        'Enchainement des plans dans le temps avec horodatage (ex: 00:00-00:05), en anglais, banal et concret (une personne ordinaire dans un quotidien calme), un seul quartier, pas de commerce ni de foule, aucune action spectaculaire.',
    },
    statut: 'experimental',
    limites: 'Jamais teste avec un vrai rendu Plotline. Ce widget n envoie pas de texte parle a Omni Flash : la replique eventuelle reste dans le prompt (Veo/Kling), sans synchro labiale garantie.',
    source: 'tmp/autres/PROMPTS-INBOX.md #3 (variation 1 "same topic"), #36',
  },
  {
    id: 'PORTRAIT_POSE_CATALOGUE',
    // Famille affichee dans le menu des recettes (Studio) : les recettes proches sont regroupees.
    groupe: 'Poses',
    nom: 'Portrait a poses (catalogue de poses)',
    type: 'IMAGE',
    widgetId: 'PORTRAIT_STUDIO',
    tier: 'B',
    accountTypeRestriction: 'INFLUENCER_CREATOR',
    // INACTIF : decision de l utilisateur (2026-10-05). Ne sera rendu
    // selectionnable qu apres le choix d un modele de generation plus
    // permissif, branche par l utilisateur lui-meme. Aucun template tant que
    // le widget n a pas de variable "pose" (voir server/data/poseCatalog.js).
    selectable: false,
    automatable: false,
    tags: ['portrait', 'poses', 'catalogue'],
    template: null,
    negativePrompt: null,
    assistHintOverrides: null,
    statut: 'reserve',
    limites: 'Donnees seulement (server/data/poseCatalog.js, 21 poses par nom de planche). Conditions au branchement : personas fictives adultes issues de la face ref, jamais le visage d une personne reelle ; ajouter une variable "pose" au widget ou un widget dedie.',
    source: 'zip pattern-images/ref-pose fourni le 2026-10-05 (hors depot)',
  },
  {
    id: 'PODCAST_PARLE',
    // Famille affichee dans le menu des recettes (Studio) : les recettes proches sont regroupees.
    groupe: 'Podcast',
    nom: 'Video podcast, plan fixe (un intervenant)',
    type: 'VIDEO',
    widgetId: 'SCENARIO_BLOG',
    tier: null,
    accountTypeRestriction: null,
    selectable: true,
    // Un podcast parle d un sujet choisi par l utilisateur : jamais automatique.
    automatable: false,
    tags: ['video', 'podcast', 'parle', 'interview', 'b-roll'],
    // Le decor de studio et le jeu d acteur sont fixes ici ; la structure des
    // plans (et les plans de coupe eventuels) est demandee a Claude via
    // assistHintOverrides, comme pour UGC_AVIS_PARLE.
    template:
      '{{scenePrompt}} Professional video podcast set: a condenser microphone on a boom arm in front of the speaker without covering the mouth, acoustic panels, warm practical lights, shallow depth of field. Fixed locked-off tripod camera with one single unchanging wide-medium vertical framing from start to end, the seated speaker visible from head to knees with the boom microphone and part of the set in frame: no zoom, no push-in, no dolly, no pan, no camera movement and no cut. Calm conversational delivery, accurate lip sync, natural pauses and small hand gestures. Maintain the same set, outfit, lighting and audio throughout.',
    negativePrompt:
      'zoom, push-in, dolly, camera movement, changing framing, cut to close-up, subtitles, captions, on-screen text, watermarks, logos, microphone covering the mouth, face drift, wardrobe changes, robotic voice, camera shake, harsh studio lighting, warped hands',
    assistHintOverrides: {
      scenePrompt:
        'Decrit en anglais UNE video verticale 9:16 de 10 secondes, un seul intervenant assis devant un micro sur bras articule dans un studio de podcast (fond au choix : panneaux acoustiques, canape, fauteuil, bibliotheque), decor et tenue gardes identiques du debut a la fin. Cadrage : UN SEUL plan fixe, camera immobile sur trepied, meme cadrage du debut a la fin (plan moyen large vertical : l intervenant assis dans son fauteuil, de la tete aux genoux ou aux pieds, avec le micro sur bras et un bout du decor bien visibles), aucun zoom, aucun travelling, aucun mouvement de camera, aucun changement de plan. N ecris jamais de plan large qui se resserre ni de gros plan final. Aucun dialogue ni texte a l ecran dans cette description, pas de description du visage.',
      scriptText:
        'Texte parle en francais, 22 a 24 mots, UNE seule idee, ton pose d intervenant de podcast qui parle a une seule personne, avec des pauses naturelles. Une seule phrase ou deux courtes, pas de guillemets, pas de didascalie, aucune statistique inventee.',
    },
    statut: 'experimental',
    limites: 'Premier essai reel (2026-11-18) : la camera avancait du plan large au gros plan (structure demandee + push-in de la DA Cinema sombre), corrige en cadrage fixe. Passe par Video Scenario (seul widget avec Omni Flash). Les plans de coupe (B-roll) dans le meme clip sont une hypothese : on ignore si Omni Flash garde la voix et la synchro labiale quand il change de plan. Avec identite verrouillee, flux 2 tours (derive d identite et bouche qui se ferme apres ~1,5 s, voir notes du 2026-10-06). Le procede d origine (#20) part d une image de studio Pinterest avec la persona incrustee : non reproduit ici.',
    source: 'tmp/autres/PROMPTS.md #20 (idee du studio et du micro) + tmp/autres/PROMPTS-INBOX.md #39 (plan moyen puis tres gros plan, 20 a 30 mots par scene)',
  },
  {
    id: 'PODCAST_MULTIPLAN',
    // Famille affichee dans le menu des recettes (Studio) : les recettes proches sont regroupees.
    groupe: 'Podcast',
    nom: 'Video podcast produite (changements de plan, plusieurs intervenants possibles)',
    type: 'VIDEO',
    widgetId: 'SCENARIO_BLOG',
    tier: null,
    accountTypeRestriction: null,
    selectable: true,
    automatable: false,
    tags: ['video', 'podcast', 'parle', 'explicatif', 'multi-plans', 'b-roll'],
    // Variante « production » de PODCAST_PARLE : la mise en scene est plus
    // scriptee (explicatif, plusieurs intervenants), donc les changements de plan
    // sont voulus. Le plan fixe, lui, reste dans PODCAST_PARLE.
    template:
      '{{scenePrompt}} Professionally produced video podcast, multi-camera editing: clean cuts between a wide establishing shot of the set, medium shots of the speaker and tighter close-ups, with a boom-arm condenser microphone in front of each speaker without covering the mouth, acoustic panels, warm practical lights, shallow depth of field. Each shot stays steady (no handheld shake). Calm conversational delivery, accurate lip sync, natural pauses and small hand gestures. Maintain the same set, outfits, lighting and audio throughout.',
    negativePrompt:
      'subtitles, captions, on-screen text, watermarks, logos, microphone covering the mouth, face drift, wardrobe changes, robotic voice, camera shake, harsh studio lighting, warped hands',
    assistHintOverrides: {
      scenePrompt:
        'Decrit en anglais UNE video verticale 9:16 de 10 secondes, filmee comme une production de podcast scriptee et explicative : un ou deux intervenants assis devant des micros sur bras articule dans un studio (panneaux acoustiques, canape, fauteuils, bibliotheque), decor et tenues gardes identiques du debut a la fin. Les changements de plan sont voulus : un plan large qui montre le studio, puis un plan moyen sur l intervenant qui parle (ou sur l interlocuteur qui ecoute, s il y en a deux), puis si besoin un gros plan, chaque plan restant stable et sans mouvement de camera. Si l idee evoque des objets, lieux ou actions concrets, tu peux ajouter UN plan de coupe (B-roll) de 2 secondes pendant que la voix continue, puis revenir a l intervenant : decris-le precisement. Aucun dialogue ni texte a l ecran dans cette description, pas de description du visage.',
      scriptText:
        'Texte parle en francais, 22 a 24 mots, UNE seule idee, ton pose d intervenant de podcast qui explique quelque chose a une seule personne, avec des pauses naturelles. Une seule phrase ou deux courtes, pas de guillemets, pas de didascalie, aucune statistique inventee.',
    },
    statut: 'experimental',
    limites: 'Jamais essaye en generation reelle. Les changements de plan dans un meme clip sont une hypothese (voix et synchro labiale gardees ?). Plusieurs intervenants : un seul visage de persona peut etre verrouille ; l interlocuteur est invente par le modele. Le plan de coupe (B-roll) dans le prompt est different de l option « Plans de coupe » de Video Scenario, qui pose des images par-dessus la video (voix intacte). Avec identite verrouillee, flux 2 tours (derive d identite, voir notes du 2026-10-06).',
    source: 'derive de PODCAST_PARLE (2026-11-18) : demande de l utilisateur de garder les changements de plan pour une production plus scriptee ou a plusieurs intervenants',
  },
];

export function getPromptPatterns() {
  return PROMPT_PATTERNS;
}

export function getPromptPatternById(id) {
  const key = String(id || '').trim().toUpperCase();
  return PROMPT_PATTERNS.find((pattern) => pattern.id === key) || null;
}
