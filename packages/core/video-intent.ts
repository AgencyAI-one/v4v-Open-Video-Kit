/** Public, provider-independent starting choices shared by Studio and agent guides. */
export const VIDEO_TYPES = [
  { id: 'advertisement', en: 'Advertisement', uk: 'Реклама', detailEn: 'Product, benefits and a clear next step', detailUk: 'Продукт, переваги та заклик до дії' },
  { id: 'presentation', en: 'Presentation', uk: 'Презентація', detailEn: 'Explain an idea with chapters and graphics', detailUk: 'Ідея, розділи та наочна графіка' },
  { id: 'podcast', en: 'Podcast / interview', uk: 'Подкаст / інтерв’ю', detailEn: 'Keep the conversation, add names and highlights', detailUk: 'Зберегти розмову, додати імена й акценти' },
  { id: 'tutorial', en: 'Tutorial / workshop', uk: 'Урок / воркшоп', detailEn: 'Steps, screen inserts and useful callouts', detailUk: 'Кроки, вставки екрана та підказки' },
  { id: 'reel', en: 'Reels / Shorts', uk: 'Reels / Shorts', detailEn: 'A short story with a strong opening', detailUk: 'Коротка історія з виразним початком' },
  { id: 'story', en: 'Story / event', uk: 'Історія / подія', detailEn: 'A narrative built from your footage', detailUk: 'Історія з ваших матеріалів' },
] as const;
