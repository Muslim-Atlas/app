import { getCuisineCategory } from '../../src/utils/cuisineHelper';

describe('getCuisineCategory', () => {
  it('normalizes primaryTypeDisplayName values cleanly (Priority 1)', () => {
    expect(
      getCuisineCategory({ primaryTypeDisplayName: { text: 'Pakistani Restaurant' } })
    ).toBe('Pakistani');
    expect(
      getCuisineCategory({ primaryTypeDisplayName: { text: 'Turkish Restaurant' } })
    ).toBe('Turkish');
    expect(
      getCuisineCategory({ primaryTypeDisplayName: { text: 'Hamburger Restaurant' } })
    ).toBe('Burgers');
    expect(
      getCuisineCategory({ primaryTypeDisplayName: { text: 'Steak House' } })
    ).toBe('Steakhouse');
    expect(
      getCuisineCategory({ primaryTypeDisplayName: { text: 'Fast Food Restaurant' } })
    ).toBe('Fast Food');
    expect(
      getCuisineCategory({ primaryTypeDisplayName: { text: 'Cafe' } })
    ).toBe('Cafe');
  });

  it('falls back to types map when primaryTypeDisplayName is generic or missing (Priority 2)', () => {
    expect(
      getCuisineCategory({
        primaryTypeDisplayName: { text: 'Halal Restaurant' },
        types: ['restaurant', 'food', 'lebanese_restaurant', 'point_of_interest'],
      })
    ).toBe('Lebanese');

    expect(
      getCuisineCategory({
        types: ['restaurant', 'indian_restaurant', 'establishment'],
      })
    ).toBe('Indian');

    expect(
      getCuisineCategory({
        primaryType: 'pizza_restaurant',
        types: ['restaurant'],
      })
    ).toBe('Pizza');
  });

  it('falls back to "Halal Eatery" when only generic types or empty inputs exist (Priority 3)', () => {
    expect(
      getCuisineCategory({ types: ['restaurant', 'food', 'point_of_interest'] })
    ).toBe('Halal Eatery');
    expect(getCuisineCategory({ primaryTypeDisplayName: { text: 'Restaurant' } })).toBe(
      'Halal Eatery'
    );
    expect(getCuisineCategory({})).toBe('Halal Eatery');
    expect(getCuisineCategory(null)).toBe('Halal Eatery');
    expect(getCuisineCategory(undefined)).toBe('Halal Eatery');
  });
});
