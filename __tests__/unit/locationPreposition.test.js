import {
  getLocationPreposition,
  getLocationType,
} from '../../src/utils/locationPreposition';

describe('locationPreposition', () => {
  describe('getLocationPreposition', () => {
    it.each([
      ['city / locality', ['locality', 'political']],
      ['postal town', ['postal_town', 'political']],
      ['sublocality', ['sublocality', 'political']],
      ['sublocality level 1', ['sublocality_level_1', 'sublocality', 'political']],
      ['neighborhood', ['neighborhood', 'political']],
      ['administrative area level 1', ['administrative_area_level_1', 'political']],
      ['administrative area level 2', ['administrative_area_level_2', 'political']],
      ['country', ['country', 'political']],
      ['postal code', ['postal_code']],
    ])('returns "in" for %s', (_, types) => {
      expect(getLocationPreposition(types)).toBe('in');
    });

    it.each([
      ['premise / building', ['premise']],
      ['subpremise', ['subpremise']],
      ['street address', ['street_address']],
      ['mosque', ['mosque', 'place_of_worship', 'point_of_interest', 'establishment']],
      ['restaurant', ['restaurant', 'food', 'point_of_interest', 'establishment']],
      ['transit station', ['transit_station', 'point_of_interest', 'establishment']],
      ['point of interest', ['point_of_interest', 'establishment']],
      ['establishment', ['establishment']],
    ])('returns "near" for %s', (_, types) => {
      expect(getLocationPreposition(types)).toBe('near');
    });

    it('defaults to "in" for empty, null, undefined, or unknown types', () => {
      expect(getLocationPreposition([])).toBe('in');
      expect(getLocationPreposition(null)).toBe('in');
      expect(getLocationPreposition(undefined)).toBe('in');
      expect(getLocationPreposition(['unknown_type'])).toBe('in');
    });
  });

  describe('getLocationType', () => {
    it('returns "area" for geographic areas and default', () => {
      expect(getLocationType(['locality', 'political'])).toBe('area');
      expect(getLocationType(['postal_code'])).toBe('area');
      expect(getLocationType([])).toBe('area');
      expect(getLocationType(null)).toBe('area');
    });

    it('returns "poi" for buildings, mosques, stations, and street addresses', () => {
      expect(getLocationType(['mosque', 'point_of_interest', 'establishment'])).toBe('poi');
      expect(getLocationType(['transit_station'])).toBe('poi');
      expect(getLocationType(['street_address'])).toBe('poi');
      expect(getLocationType(['premise'])).toBe('poi');
    });
  });
});
