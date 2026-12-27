import React from 'react';
import { fireEvent, render, waitFor } from '@testing-library/react-native';
import { Alert, Linking } from 'react-native';
import ProfileScreen from '../../src/screens/ProfileScreen';
import { AuthContext } from '../../src/context/AuthContext';
import { ThemeProvider } from '../../src/context/ThemeContext';

const SUPPORT_URL = 'https://buymeacoffee.com/muslimatlas';

const renderProfile = ({ user = null, isLoggedIn = false } = {}) => {
  const navigation = { navigate: jest.fn() };
  const authValue = {
    user,
    isLoggedIn,
    logout: jest.fn(),
    loginWithEmail: jest.fn(),
  };

  const result = render(
    <AuthContext.Provider value={authValue}>
      <ThemeProvider>
        <ProfileScreen navigation={navigation} />
      </ThemeProvider>
    </AuthContext.Provider>
  );

  return { ...result, navigation };
};

describe('ProfileScreen', () => {
  beforeEach(() => {
    jest.spyOn(Linking, 'canOpenURL').mockResolvedValue(true);
    jest.spyOn(Linking, 'openURL').mockResolvedValue();
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('opens LoginModal when a signed-out user selects Sign In', async () => {
    const { getByText, findByText } = renderProfile();

    await waitFor(() => {
      expect(getByText('Sign In')).toBeTruthy();
    });
    fireEvent.press(getByText('Sign In'));

    expect(await findByText('Join the Community')).toBeTruthy();
  });

  it('shows the signed-in user email and Sign Out action', async () => {
    const { getByText } = renderProfile({
      user: { email: 'user@muslimatlas.com' },
      isLoggedIn: true,
    });

    await waitFor(() => {
      expect(getByText('user@muslimatlas.com')).toBeTruthy();
      expect(getByText('Sign Out')).toBeTruthy();
    });
  });

  it('navigates to Settings from the Settings row', async () => {
    const { getByRole, getByText, navigation } = renderProfile();

    await waitFor(() => {
      expect(getByText('Settings')).toBeTruthy();
    });
    fireEvent.press(getByRole('button', { name: 'Settings' }));

    expect(navigation.navigate).toHaveBeenCalledWith('Settings');
  });

  it('does not expose the signed-in identity row as an action', async () => {
    const { getByText, queryByRole } = renderProfile({
      user: { email: 'user@muslimatlas.com' },
      isLoggedIn: true,
    });

    await waitFor(() => {
      expect(getByText('user@muslimatlas.com')).toBeTruthy();
    });

    expect(queryByRole('button', { name: 'user@muslimatlas.com' })).toBeNull();
  });

  it('opens the support link from the Support row', async () => {
    const { getByText } = renderProfile();

    await waitFor(() => {
      expect(getByText('Support Server Costs')).toBeTruthy();
    });
    fireEvent.press(getByText('Support Server Costs'));

    await waitFor(() => {
      expect(Linking.openURL).toHaveBeenCalledWith(SUPPORT_URL);
    });
  });

  it('shows an alert when the support link cannot be opened', async () => {
    jest.spyOn(Alert, 'alert');
    Linking.openURL.mockRejectedValue(new Error('Unable to open URL'));
    const consoleError = jest.spyOn(console, 'error').mockImplementation(() => {});
    const { getByText } = renderProfile();

    await waitFor(() => {
      expect(getByText('Support Server Costs')).toBeTruthy();
    });
    fireEvent.press(getByText('Support Server Costs'));

    await waitFor(() => {
      expect(Alert.alert).toHaveBeenCalledWith(
        'Unable to open URL',
        'Could not open the browser link.'
      );
    });
    expect(consoleError).toHaveBeenCalled();
  });
});
