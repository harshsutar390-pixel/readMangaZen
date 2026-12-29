import { MangaTitle, ReadingProgress } from '../types/manga';

export interface RecommendedTitle {
  manga: MangaTitle;
  score: number;
  reason: string;
}

/**
 * Scores titles by genres & tags read, ratings given, My List affinities,
 * and overall popularity. Guests without reading history see trending titles.
 */
export function computeRecommendations(
  catalog: MangaTitle[],
  progressMap: Record<string, ReadingProgress>,
  myList: string[],
  userRatings: Record<string, number>,
  limitCount = 8
): { items: RecommendedTitle[]; isPersonalized: boolean; leadReason: string } {
  const engagedIds = new Set<string>([
    ...Object.keys(progressMap),
    ...myList,
    ...Object.keys(userRatings),
  ]);

  if (engagedIds.size === 0) {
    const trending = [...catalog]
      .sort((a, b) => (a.trendingRank ?? 99) - (b.trendingRank ?? 99) || b.views - a.views)
      .slice(0, limitCount)
      .map((manga) => ({
        manga,
        score: manga.views,
        reason: 'Trending among readers',
      }));
    return {
      items: trending,
      isPersonalized: false,
      leadReason: 'Trending picks across MangaZen',
    };
  }

  const genreWeights: Record<string, number> = {};
  const tagWeights: Record<string, number> = {};
  const sourceByGenre: Record<string, string> = {};

  engagedIds.forEach((id) => {
    const source = catalog.find((m) => m.id === id);
    if (!source) return;
    const rating = userRatings[id] ?? 0;
    const baseWeight =
      (progressMap[id] ? 3 : 0) +
      (myList.includes(id) ? 2 : 0) +
      (rating >= 4 ? 4 : rating === 3 ? 1 : rating > 0 ? -2 : 0);

    if (baseWeight <= 0) return;

    source.genres.forEach((g) => {
      genreWeights[g] = (genreWeights[g] || 0) + baseWeight;
      if (!sourceByGenre[g]) sourceByGenre[g] = source.title;
    });
    source.tags.forEach((t) => {
      tagWeights[t] = (tagWeights[t] || 0) + baseWeight * 0.6;
    });
  });

  const maxViews = Math.max(1, ...catalog.map((m) => m.views));

  const scored: RecommendedTitle[] = catalog
    .filter((m) => !engagedIds.has(m.id))
    .map((manga) => {
      let topGenre = '';
      let topGenreWeight = 0;
      let affinityScore = 0;

      manga.genres.forEach((g) => {
        const w = genreWeights[g] || 0;
        affinityScore += w * 10;
        if (w > topGenreWeight) {
          topGenreWeight = w;
          topGenre = g;
        }
      });

      manga.tags.forEach((t) => {
        affinityScore += (tagWeights[t] || 0) * 6;
      });

      const popularityScore =
        (manga.views / maxViews) * 14 + (manga.ratingCount > 0 ? manga.rating * 3 : 0);
      const total = affinityScore + popularityScore;

      const reason =
        topGenre && sourceByGenre[topGenre]
          ? `Because you read ${sourceByGenre[topGenre]}`
          : manga.ratingCount > 0 && manga.rating >= 4.8
          ? 'Top rated match for you'
          : 'Popular in the catalog';

      return { manga, score: total, reason };
    })
    .sort((a, b) => b.score - a.score)
    .slice(0, limitCount);

  if (scored.length === 0) {
    const fallback = [...catalog]
      .sort((a, b) => b.rating - a.rating)
      .slice(0, limitCount)
      .map((manga) => ({ manga, score: manga.rating, reason: 'Top rated across MangaZen' }));
    return { items: fallback, isPersonalized: false, leadReason: 'Top rated across MangaZen' };
  }

  return {
    items: scored,
    isPersonalized: true,
    leadReason: scored[0].reason,
  };
}
