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

  it('returns null for generic, service, or empty inputs (never shows Delivery/Takeaway/Halal Eatery)', () => {
    expect(
      getCuisineCategory({ types: ['restaurant', 'food', 'point_of_interest'] })
    ).toBeNull();
    expect(getCuisineCategory({ types: ['meal_delivery', 'restaurant'] })).toBeNull();
    expect(getCuisineCategory({ types: ['meal_takeaway'] })).toBeNull();
    expect(getCuisineCategory({ primaryTypeDisplayName: { text: 'Meal Delivery' } })).toBeNull();
    expect(getCuisineCategory({ primaryTypeDisplayName: { text: 'Delivery' } })).toBeNull();
    expect(getCuisineCategory({ primaryTypeDisplayName: { text: 'Takeaway' } })).toBeNull();
    expect(getCuisineCategory({ primaryTypeDisplayName: { text: 'Halal Eatery' } })).toBeNull();
    expect(getCuisineCategory({ primaryTypeDisplayName: { text: 'Restaurant' } })).toBeNull();
    expect(getCuisineCategory({})).toBeNull();
    expect(getCuisineCategory(null)).toBeNull();
    expect(getCuisineCategory(undefined)).toBeNull();
  });
});
