/** Names a smallest number of stars. */
export const ratingLabel = (stars: number) =>
  stars >= 5 ? '5 stars' : `${stars} ${stars === 1 ? 'star' : 'stars'} and up`
