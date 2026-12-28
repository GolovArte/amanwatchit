import type { RpgVoiceProfile } from '../types/idleRpg.ts';

/**
 * Canonical TTS voice assignments for all Eldoria characters (Hero + all 16 NPCs).
 * Kept in source control so every future chapter, quest stage, or dialogue line
 * voiced for these characters consistently reuses the exact same voice and delivery style.
 */
export const CHARACTER_VOICE_PROFILES: Readonly<Record<string, RpgVoiceProfile>> = {
  hero: {
    model: 'gemini-3.8-flash-tts',
    voice: 'Puck',
    language: 'ru-RU',
    style: 'Witty, upbeat young fantasy RPG hero speaking Russian with lighthearted irony',
  },
  commander_roland: {
    model: 'gemini-3.8-flash-tts',
    voice: 'Orus',
    language: 'ru-RU',
    style:
      'Firm, commanding, noble male garrison captain speaking Russian with steady military authority',
  },
  blacksmith_torin: {
    model: 'gemini-3.8-flash-tts',
    voice: 'Fenrir',
    language: 'ru-RU',
    style: 'Deep, gruff, hearty male master blacksmith speaking Russian with warm forge pride',
  },
  herbalist_mira: {
    model: 'gemini-3.8-flash-tts',
    voice: 'Kore',
    language: 'ru-RU',
    style:
      'Calm, warm, gentle female herbalist and alchemist speaking Russian with soothing botanical wisdom',
  },
  ranger_lyra: {
    model: 'gemini-3.8-flash-tts',
    voice: 'Zephyr',
    language: 'ru-RU',
    style:
      'Confident, alert, crisp female swamp ranger and guide speaking Russian with steady focus',
  },
  archmage_vane: {
    model: 'gemini-3.8-flash-tts',
    voice: 'Umbriel',
    language: 'ru-RU',
    style:
      'Measured, mysterious, scholarly elder male archmage speaking Russian with quiet gravitas',
  },
  mayor_aldrick: {
    model: 'gemini-3.8-flash-tts',
    voice: 'Charon',
    language: 'ru-RU',
    style:
      'Expressive, slightly flustered, warm theatrical fantasy town mayor speaking Russian with clear comedic timing',
  },
  artisan_freya: {
    model: 'gemini-3.8-flash-tts',
    voice: 'Aoede',
    language: 'ru-RU',
    style:
      'Energetic, hearty, strong female master weaponsmith speaking Russian with lively admiration',
  },
  shopkeeper_marta: {
    model: 'gemini-3.8-flash-tts',
    voice: 'Leda',
    language: 'ru-RU',
    style:
      'Chatty, brisk, expressive female market merchant speaking Russian with dramatic amazement',
  },
  bard_lucian: {
    model: 'gemini-3.8-flash-tts',
    voice: 'Sadachbia',
    language: 'ru-RU',
    style:
      'Playful, lyrical, flamboyant male fantasy bard speaking Russian with upbeat theatrical flair',
  },
  innkeeper_bram: {
    model: 'gemini-3.8-flash-tts',
    voice: 'Algenib',
    language: 'ru-RU',
    style: 'Booming, jovial, burly male tavern innkeeper speaking Russian with gruff hospitality',
  },
  informant_silas: {
    model: 'gemini-3.8-flash-tts',
    voice: 'Enceladus',
    language: 'ru-RU',
    style:
      'Sly, hushed, conspiratorial male tavern informant speaking Russian in a sharp knowing tone',
  },
  aman: {
    model: 'custom-recording',
    voice: 'Aman (оригинальная запись)',
    language: 'ru-RU',
    style: 'Charismatic golden-bar maestro with warm welcoming tavern flair',
  },
  priestess_eliara: {
    model: 'gemini-3.8-flash-tts',
    voice: 'Despina',
    language: 'ru-RU',
    style: 'Serene, melodic, reverent female temple priestess speaking Russian with quiet grace',
  },
  jeweler_corvus: {
    model: 'gemini-3.8-flash-tts',
    voice: 'Schedar',
    language: 'ru-RU',
    style:
      'Sharp, eccentric, observant male antiquarian jeweler speaking Russian with brisk precision',
  },
  peddler_zark: {
    model: 'gemini-3.8-flash-tts',
    voice: 'Achird',
    language: 'ru-RU',
    style:
      'Furtive, raspy, quick-talking male relic peddler speaking Russian with a secretive wink',
  },
  chronicler_eldrin: {
    model: 'gemini-3.8-flash-tts',
    voice: 'Rasalgethi',
    language: 'ru-RU',
    style:
      'Eccentric, animated, elderly male chronicler speaking Russian with urgent scholarly excitement',
  },
  shen: {
    model: 'gemini-3.8-flash-tts',
    voice: 'Gacrux',
    language: 'ru-RU',
    style:
      'Deep, booming, imperious ancient stone-and-fire dragon emperor speaking Russian with theatrical menace',
  },
  valmont: {
    model: 'gemini-3.8-flash-tts',
    voice: 'Iapetus',
    language: 'ru-RU',
    style:
      'Refined, pompous, dramatic crime syndicate boss speaking Russian with aristocratic arrogance',
  },
  finnick: {
    model: 'gemini-3.8-flash-tts',
    voice: 'Algieba',
    language: 'ru-RU',
    style:
      'Nervous, expressive, comedic bandit henchman speaking Russian with hurried bravado',
  },
  chow: {
    model: 'gemini-3.8-flash-tts',
    voice: 'Sadaltager',
    language: 'ru-RU',
    style:
      'High-strung, slightly anxious bespectacled thief speaking Russian with brisk nervous energy',
  },
  krys: {
    model: 'gemini-3.8-flash-tts',
    voice: 'Zubenelgenubi',
    language: 'ru-RU',
    style:
      'Goofy, dim-witted, panicked thug speaking Russian with exaggerated comedic emotion',
  },
  hero_yang: {
    model: 'gemini-3.8-flash-tts',
    voice: 'Puck',
    language: 'ru-RU',
    style:
      'Smug, rebellious, cocky evil-twin version of the young fantasy RPG hero speaking Russian',
  },
  el_toro: {
    model: 'gemini-3.8-flash-tts',
    voice: 'Orus',
    language: 'ru-RU',
    style:
      'Booming, theatrical masked wrestling champion speaking Russian with larger-than-life pride',
  },
  sir_super_moose: {
    model: 'gemini-3.8-flash-tts',
    voice: 'Achernar',
    language: 'ru-RU',
    style:
      'Pomposity-filled, lively miniature animated wooden knight figurine speaking Russian with heroic theatricality',
  },
  windmill_watchman: {
    model: 'gemini-3.8-flash-tts',
    voice: 'Algenib',
    language: 'ru-RU',
    style:
      'Spry, cheerful, spirited ninety-year-old elder speaking Russian with sudden youthful vigor',
  },
  black_hand_mercenary: {
    model: 'gemini-3.8-flash-tts',
    voice: 'Fenrir',
    language: 'ru-RU',
    style: 'Cocky, gruff bandit bruiser speaking Russian with swagger',
  },
  // --- Upper District (Верхний квартал): 7 unused prebuilt Gemini TTS voices + 5 tailored male voices ---
  astrologer_selena: {
    model: 'gemini-3.8-flash-tts',
    voice: 'Erinome',
    language: 'ru-RU',
    style:
      'Clear, articulate, composed female royal astrologer speaking Russian with scholarly precision and subtle wonder',
  },
  registrar_helga: {
    model: 'gemini-3.8-flash-tts',
    voice: 'Autonoe',
    language: 'ru-RU',
    style:
      'Brisk, confident, no-nonsense female adventurers guild registrar speaking Russian with crisp bureaucratic authority',
  },
  horologist_gideon: {
    model: 'gemini-3.8-flash-tts',
    voice: 'Schedar',
    language: 'ru-RU',
    style:
      'Measured, meticulous, rhythmic middle-aged male master clockmaker speaking Russian with calm mechanical pride',
  },
  treasurer_clara: {
    model: 'gemini-3.8-flash-tts',
    voice: 'Pulcherrima',
    language: 'ru-RU',
    style:
      'Poised, sharp, dignified female royal bank treasurer speaking Russian with effortless aristocratic authority',
  },
  bathkeeper_nerissa: {
    model: 'gemini-3.8-flash-tts',
    voice: 'Sulafat',
    language: 'ru-RU',
    style:
      'Warm, serene, soothing female thermal bathhouse healer speaking Russian with gentle restorative hospitality',
  },
  gladiator_marcus: {
    model: 'gemini-3.8-flash-tts',
    voice: 'Iapetus',
    language: 'ru-RU',
    style:
      'Stern, weathered, commanding veteran male duel arena referee speaking Russian with disciplined honor',
  },
  virtuosa_amelia: {
    model: 'gemini-3.8-flash-tts',
    voice: 'Laomedeia',
    language: 'ru-RU',
    style:
      'Lyrical, lively, graceful female bardic amphitheater virtuosa speaking Russian with bright theatrical warmth',
  },
  gatekeeper_kaelen: {
    model: 'gemini-3.8-flash-tts',
    voice: 'Umbriel',
    language: 'ru-RU',
    style:
      'Calm, resonant, vigilant male arcane waygate sentinel speaking Russian with quiet mystical composure',
  },
  herald_bramwell: {
    model: 'gemini-3.8-flash-tts',
    voice: 'Rasalgethi',
    language: 'ru-RU',
    style:
      'Cheerful, ringing, booming male city herald speaking Russian with festive town-crier gusto',
  },
  courier_iris: {
    model: 'gemini-3.8-flash-tts',
    voice: 'Callirrhoe',
    language: 'ru-RU',
    style:
      'Bright, friendly, nimble young female city courier speaking Russian with upbeat hurried charm',
  },
  gardener_fiona: {
    model: 'gemini-3.8-flash-tts',
    voice: 'Vindemiatrix',
    language: 'ru-RU',
    style:
      'Gentle, mellow, kindhearted female royal avenue gardener speaking Russian with cozy neighborly warmth',
  },
  lamplighter_tobias: {
    model: 'gemini-3.8-flash-tts',
    voice: 'Enceladus',
    language: 'ru-RU',
    style:
      'Soft, warm, reflective older male evening lamplighter speaking Russian with gentle storyteller calm',
  },
  detective_iris: {
    model: 'gemini-3.8-flash-tts',
    voice: 'Erinome',
    language: 'ru-RU',
    style:
      'Clever, sharp, poised young female detective-rogue speaking Russian with wry curiosity and quiet confidence',
  },
  manya: {
    model: 'gemini-3.8-flash-tts',
    voice: 'Umbriel',
    language: 'ru-RU',
    style:
      'Low, laconic, deadpan burly cat bruiser speaking Russian with calm grumpy warmth and dry humor',
  },
  maid_snezhok: {
    model: 'gemini-3.8-flash-tts',
    voice: 'Aoede',
    language: 'ru-RU',
    style:
      'Playful, cheeky, energetic teasing castle maid and blackjack croupier speaking Russian with sassy charm and lively laughter',
  },
  maid_ugolyok: {
    model: 'gemini-3.8-flash-tts',
    voice: 'Sulafat',
    language: 'ru-RU',
    style:
      'Velvety, warm, confident, subtly smoky young female castle companion and high-stakes croupier speaking Russian with effortless dry wit, calm ember allure, and knowing amusement',
  },
  gnome_scout_captive: {
    model: 'gemini-3.8-flash-tts',
    voice: 'Zubenelgenubi',
    language: 'ru-RU',
    style:
      'Squeaky, fast-talking, mischievous yet easily panicked tiny bearded underpants gnome scout speaking Russian with comedic bravado',
  },
};

export function getCharacterVoiceProfile(characterId: string): RpgVoiceProfile | undefined {
  return CHARACTER_VOICE_PROFILES[characterId];
}

/**
 * Additional canonical voice assignments for recurring story characters,
 * villains, and quest-specific cameo speakers in Eldoria dialogues.
 */
export const STORY_SPEAKER_VOICE_PROFILES: Readonly<Record<string, RpgVoiceProfile>> = {
  aman_quest: {
    model: 'gemini-3.8-flash-tts',
    voice: 'Alnilam',
    language: 'ru-RU',
    style:
      'Charismatic, warm, playful male tavern bar maestro hosting a Russian fantasy erudition quiz',
  },
  shen: {
    model: 'gemini-3.8-flash-tts',
    voice: 'Gacrux',
    language: 'ru-RU',
    style:
      'Deep, booming, imperious ancient stone-and-fire dragon emperor speaking Russian with theatrical menace',
  },
  valmont: {
    model: 'gemini-3.8-flash-tts',
    voice: 'Iapetus',
    language: 'ru-RU',
    style:
      'Refined, pompous, dramatic crime syndicate boss speaking Russian with aristocratic arrogance',
  },
  finnick: {
    model: 'gemini-3.8-flash-tts',
    voice: 'Algieba',
    language: 'ru-RU',
    style:
      'Nervous, expressive, comedic bandit henchman speaking Russian with hurried bravado',
  },
  chow: {
    model: 'gemini-3.8-flash-tts',
    voice: 'Sadaltager',
    language: 'ru-RU',
    style:
      'High-strung, slightly anxious bespectacled thief speaking Russian with brisk nervous energy',
  },
  krys: {
    model: 'gemini-3.8-flash-tts',
    voice: 'Zubenelgenubi',
    language: 'ru-RU',
    style:
      'Goofy, dim-witted, panicked thug speaking Russian with exaggerated comedic emotion',
  },
  el_toro: {
    model: 'gemini-3.8-flash-tts',
    voice: 'Orus',
    language: 'ru-RU',
    style:
      'Booming, theatrical masked wrestling champion speaking Russian with larger-than-life pride',
  },
  sir_super_moose: {
    model: 'gemini-3.8-flash-tts',
    voice: 'Achernar',
    language: 'ru-RU',
    style:
      'Pomposity-filled, lively miniature animated wooden knight figurine speaking Russian with heroic theatricality',
  },
  windmill_watchman: {
    model: 'gemini-3.8-flash-tts',
    voice: 'Algenib',
    language: 'ru-RU',
    style:
      'Spry, cheerful, spirited ninety-year-old elder speaking Russian with sudden youthful vigor',
  },
  black_hand_mercenary: {
    model: 'gemini-3.8-flash-tts',
    voice: 'Fenrir',
    language: 'ru-RU',
    style:
      'Cocky, gruff bandit bruiser speaking Russian with swagger',
  },
};

export function resolveDialogueSpeakerVoice(speakerName: string): {
  speakerKey: string;
  profile: RpgVoiceProfile;
} {
  const s = speakerName.trim();
  if (s === 'Aman') {
    return { speakerKey: 'aman', profile: STORY_SPEAKER_VOICE_PROFILES.aman_quest };
  }
  if (s === 'Третья личность') {
    return {
      speakerKey: 'aman_third_persona',
      profile: {
        ...STORY_SPEAKER_VOICE_PROFILES.aman_quest,
        style:
          'Deep, resonant, commanding male voice with cosmic grandeur and dark amusement speaking deliberate theatrical Russian',
      },
    };
  }
  if (s === 'Вторая личность') {
    return {
      speakerKey: 'aman_second_persona',
      profile: {
        ...STORY_SPEAKER_VOICE_PROFILES.aman_quest,
        style:
          'Deadly quiet, ice-cold, low whisper-calm menacing male voice speaking clipped chilling Russian with absolute finality',
      },
    };
  }
  if (s.startsWith('Герой') || s.startsWith('Дерзкий Двойник')) {
    const base = CHARACTER_VOICE_PROFILES.hero;
    if (s.includes('Ян')) {
      return {
        speakerKey: 'hero_yang',
        profile: {
          ...base,
          model: 'gemini-3.8-flash-tts',
          style: 'Smug, rebellious, cocky evil-twin version of the young fantasy RPG hero speaking Russian',
        },
      };
    }
    return { speakerKey: 'hero', profile: { ...base, model: 'gemini-3.8-flash-tts' } };
  }
  if (s.startsWith('Мэр Олдрик')) {
    return {
      speakerKey: 'mayor_aldrick',
      profile: { ...CHARACTER_VOICE_PROFILES.mayor_aldrick, model: 'gemini-3.8-flash-tts' },
    };
  }
  if (s.startsWith('Оружейница Фрея')) {
    return {
      speakerKey: 'artisan_freya',
      profile: { ...CHARACTER_VOICE_PROFILES.artisan_freya, model: 'gemini-3.8-flash-tts' },
    };
  }
  if (s.startsWith('Торговка Марта')) {
    return {
      speakerKey: 'shopkeeper_marta',
      profile: { ...CHARACTER_VOICE_PROFILES.shopkeeper_marta, model: 'gemini-3.8-flash-tts' },
    };
  }
  if (s.startsWith('Бард Люциан')) {
    return {
      speakerKey: 'bard_lucian',
      profile: { ...CHARACTER_VOICE_PROFILES.bard_lucian, model: 'gemini-3.8-flash-tts' },
    };
  }
  if (s.startsWith('Информатор Сайлас')) {
    const base = CHARACTER_VOICE_PROFILES.informant_silas;
    return {
      speakerKey: 'informant_silas',
      profile: {
        ...base,
        model: 'gemini-3.8-flash-tts',
        style: s.includes('запыхавшимся')
          ? 'Out-of-breath, urgent, alarmed male informant speaking Russian fast'
          : base.style,
      },
    };
  }
  if (s.startsWith('Ювелир Корвус')) {
    return {
      speakerKey: 'jeweler_corvus',
      profile: { ...CHARACTER_VOICE_PROFILES.jeweler_corvus, model: 'gemini-3.8-flash-tts' },
    };
  }
  if (s.startsWith('Летописец Элдрин')) {
    const base = CHARACTER_VOICE_PROFILES.chronicler_eldrin;
    return {
      speakerKey: 'chronicler_eldrin',
      profile: {
        ...base,
        model: 'gemini-3.8-flash-tts',
        style: s.includes('кричит')
          ? 'Urgent, shouting elderly fantasy wizard chronicler speaking Russian with dramatic energy'
          : base.style,
      },
    };
  }
  if (s.startsWith('Странник Зарк')) {
    return {
      speakerKey: 'peddler_zark',
      profile: { ...CHARACTER_VOICE_PROFILES.peddler_zark, model: 'gemini-3.8-flash-tts' },
    };
  }
  if (s.startsWith('Корчмарь Брам')) {
    return {
      speakerKey: 'innkeeper_bram',
      profile: { ...CHARACTER_VOICE_PROFILES.innkeeper_bram, model: 'gemini-3.8-flash-tts' },
    };
  }
  if (s.startsWith('Жрица Элиара')) {
    return {
      speakerKey: 'priestess_eliara',
      profile: { ...CHARACTER_VOICE_PROFILES.priestess_eliara, model: 'gemini-3.8-flash-tts' },
    };
  }
  if (s.includes('Шэнь')) {
    return { speakerKey: 'shen', profile: STORY_SPEAKER_VOICE_PROFILES.shen };
  }
  if (s.startsWith('Вальмонт')) {
    const base = STORY_SPEAKER_VOICE_PROFILES.valmont;
    return {
      speakerKey: 'valmont',
      profile: s.includes('простуженно')
        ? { ...base, style: 'Nasal, sneezing, irritable crime syndicate boss with a head cold speaking Russian' }
        : base,
    };
  }
  if (s.startsWith('Финник') || s.includes('бывший Финник')) {
    const base = STORY_SPEAKER_VOICE_PROFILES.finnick;
    return {
      speakerKey: 'finnick',
      profile: s.includes('Утка')
        ? { ...base, style: 'Comical squawking, panicked bandit turned into a duck speaking Russian' }
        : s.includes('запыхавшись')
          ? { ...base, style: 'Panting, out-of-breath comical bandit running fast speaking Russian' }
          : base,
    };
  }
  if (s.startsWith('Чой')) {
    return { speakerKey: 'chow', profile: STORY_SPEAKER_VOICE_PROFILES.chow };
  }
  if (s.includes('Крыс')) {
    const base = STORY_SPEAKER_VOICE_PROFILES.krys;
    return {
      speakerKey: 'krys',
      profile: s.includes('Дух')
        ? { ...base, style: 'Echoing, frantic ghostly voice of a panicked thief speaking Russian' }
        : base,
    };
  }
  if (s.startsWith('Эль Торо')) {
    return { speakerKey: 'el_toro', profile: STORY_SPEAKER_VOICE_PROFILES.el_toro };
  }
  if (s.startsWith('Сэр Супер-Лось')) {
    return { speakerKey: 'sir_super_moose', profile: STORY_SPEAKER_VOICE_PROFILES.sir_super_moose };
  }
  if (s.startsWith('Сторож мельницы')) {
    return { speakerKey: 'windmill_watchman', profile: STORY_SPEAKER_VOICE_PROFILES.windmill_watchman };
  }
  if (s.startsWith('Наёмник Чёрной Перчатки')) {
    return {
      speakerKey: 'black_hand_mercenary',
      profile: STORY_SPEAKER_VOICE_PROFILES.black_hand_mercenary,
    };
  }
  if (s.startsWith('Астролог Селена')) {
    return { speakerKey: 'astrologer_selena', profile: CHARACTER_VOICE_PROFILES.astrologer_selena };
  }
  if (s.startsWith('Регистратор Хельга')) {
    return { speakerKey: 'registrar_helga', profile: CHARACTER_VOICE_PROFILES.registrar_helga };
  }
  if (s.startsWith('Часовщик Гидеон')) {
    return { speakerKey: 'horologist_gideon', profile: CHARACTER_VOICE_PROFILES.horologist_gideon };
  }
  if (s.startsWith('Казначей Клара')) {
    return { speakerKey: 'treasurer_clara', profile: CHARACTER_VOICE_PROFILES.treasurer_clara };
  }
  if (s.startsWith('Хранительница Нерисса')) {
    return { speakerKey: 'bathkeeper_nerissa', profile: CHARACTER_VOICE_PROFILES.bathkeeper_nerissa };
  }
  if (s.startsWith('Распорядитель Маркус')) {
    return { speakerKey: 'gladiator_marcus', profile: CHARACTER_VOICE_PROFILES.gladiator_marcus };
  }
  if (s.startsWith('Маэстра Амелия')) {
    return { speakerKey: 'virtuosa_amelia', profile: CHARACTER_VOICE_PROFILES.virtuosa_amelia };
  }
  if (s.startsWith('Хранитель врат Кайлен')) {
    return { speakerKey: 'gatekeeper_kaelen', profile: CHARACTER_VOICE_PROFILES.gatekeeper_kaelen };
  }
  if (s.startsWith('Глашатай Брамвелл')) {
    return { speakerKey: 'herald_bramwell', profile: CHARACTER_VOICE_PROFILES.herald_bramwell };
  }
  if (s.startsWith('Курьер Айрис')) {
    return { speakerKey: 'courier_iris', profile: CHARACTER_VOICE_PROFILES.courier_iris };
  }
  if (s.startsWith('Садовница Фиона')) {
    return { speakerKey: 'gardener_fiona', profile: CHARACTER_VOICE_PROFILES.gardener_fiona };
  }
  if (s.startsWith('Кузнец Торин')) {
    return {
      speakerKey: 'blacksmith_torin',
      profile: { ...CHARACTER_VOICE_PROFILES.blacksmith_torin, model: 'gemini-3.8-flash-tts' },
    };
  }
  if (s.startsWith('Командир Роланд')) {
    return {
      speakerKey: 'commander_roland',
      profile: { ...CHARACTER_VOICE_PROFILES.commander_roland, model: 'gemini-3.8-flash-tts' },
    };
  }
  if (s.startsWith('Айрис') || s.startsWith('Детектив Айрис')) {
    return {
      speakerKey: 'detective_iris',
      profile: { ...CHARACTER_VOICE_PROFILES.detective_iris, model: 'gemini-3.8-flash-tts' },
    };
  }
  if (s.startsWith('Маня')) {
    return {
      speakerKey: 'manya',
      profile: { ...CHARACTER_VOICE_PROFILES.manya, model: 'gemini-3.8-flash-tts' },
    };
  }
  if (s.startsWith('Снежок')) {
    return {
      speakerKey: 'maid_snezhok',
      profile: { ...CHARACTER_VOICE_PROFILES.maid_snezhok, model: 'gemini-3.8-flash-tts' },
    };
  }
  if (s.startsWith('Уголёк')) {
    return {
      speakerKey: 'maid_ugolyok',
      profile: { ...CHARACTER_VOICE_PROFILES.maid_ugolyok, model: 'gemini-3.8-flash-tts' },
    };
  }
  if (s.startsWith('Гномик') || s.startsWith('Шмыг') || s.startsWith('Пленный гномик')) {
    return {
      speakerKey: 'gnome_scout_captive',
      profile: { ...CHARACTER_VOICE_PROFILES.gnome_scout_captive, model: 'gemini-3.8-flash-tts' },
    };
  }
  if (s.startsWith('Фонарщик Тобиас')) {
    return { speakerKey: 'lamplighter_tobias', profile: CHARACTER_VOICE_PROFILES.lamplighter_tobias };
  }
  return {
    speakerKey: 'hero',
    profile: { ...CHARACTER_VOICE_PROFILES.hero, model: 'gemini-3.8-flash-tts' },
  };
}

