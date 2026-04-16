import React, { useState, useCallback, useRef } from 'react';
import {
  View,
  Text,
  TextInput,
  Pressable,
  StyleSheet,
  ActivityIndicator,
  Platform,
  Keyboard,
} from 'react-native';
import { Feather } from '../../../components/VectorIcons';
import { useConfirm } from '../../../contexts/ConfirmContext';
import { useTheme } from '@/hooks/useTheme';

type AccountType = 'renter' | 'individual' | 'agent' | 'company';

interface LocationStepProps {
  accountType: AccountType;
  onLocationSelect: (location: {
    state: string;
    city: string;
    borough?: string;
    neighborhood?: string;
    lat?: number;
    lng?: number;
  }) => void;
}

interface Prediction {
  placeId: string;
  mainText: string;
  secondaryText: string;
  description: string;
}

interface SelectedLocation {
  city: string;
  state: string;
  neighborhood: string;
  borough?: string;
  lat: number;
  lng: number;
}

const NOMINATIM_BASE = 'https://nominatim.openstreetmap.org';

interface NominatimResult {
  place_id: number;
  display_name: string;
  lat: string;
  lon: string;
  address?: {
    city?: string;
    town?: string;
    village?: string;
    hamlet?: string;
    suburb?: string;
    neighbourhood?: string;
    borough?: string;
    county?: string;
    state?: string;
    state_code?: string;
    country?: string;
  };
}

const searchLocations = async (text: string): Promise<NominatimResult[]> => {
  const res = await fetch(
    `${NOMINATIM_BASE}/search?q=${encodeURIComponent(text)}&countrycodes=us&format=json&addressdetails=1&limit=5`,
    { headers: { 'User-Agent': 'RhomeApp/1.0' } }
  );
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
};

const extractLocation = (result: NominatimResult) => {
  const addr = result.address || {};
  const city = addr.city || addr.town || addr.village || addr.hamlet || addr.borough || addr.county || '';
  const state = addr.state || '';
  const neighborhood = addr.neighbourhood || addr.suburb || '';
  const borough = addr.borough || '';
  return {
    city,
    state,
    neighborhood,
    borough,
    lat: parseFloat(result.lat) || 0,
    lng: parseFloat(result.lon) || 0,
  };
};

export const LocationStep: React.FC<LocationStepProps> = ({
  accountType,
  onLocationSelect,
}) => {
  const { theme } = useTheme();
  const styles = createStyles(theme);
  const { alert: showAlert } = useConfirm();
  const [query, setQuery] = useState('');
  const [predictions, setPredictions] = useState<Prediction[]>([]);
  const [loading, setLoading] = useState(false);
  const [searched, setSearched] = useState(false);
  const [selected, setSelected] = useState<SelectedLocation | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [searchFailed, setSearchFailed] = useState(false);
  const debounceRef = useRef<NodeJS.Timeout | null>(null);
  const inputRef = useRef<TextInput>(null);

  const headlines: Record<AccountType, string> = {
    renter: 'Where are you looking?',
    individual: 'Where is your property?',
    agent: 'Where do you work?',
    company: 'Where are your properties?',
  };

  const nominatimResults = useRef<NominatimResult[]>([]);

  const fetchPredictions = useCallback(async (text: string) => {
    if (text.length < 2) {
      setPredictions([]);
      setSearched(false);
      return;
    }

    setLoading(true);
    setError(null);

    try {
      const results = await searchLocations(text);
      nominatimResults.current = results;
      setSearchFailed(false);

      if (results.length === 0) {
        setPredictions([]);
      } else {
        setPredictions(
          results.map((r) => {
            const parts = r.display_name.split(', ');
            const mainText = parts[0] || '';
            const secondaryText = parts.slice(1, 3).join(', ');
            return {
              placeId: String(r.place_id),
              mainText,
              secondaryText,
              description: r.display_name,
            };
          })
        );
      }
    } catch (err: any) {
      console.warn('Location search error:', err?.message || err);
      setSearchFailed(true);
      setError('Search unavailable. Type your city, state and tap Next.');
      setPredictions([]);
    } finally {
      setLoading(false);
      setSearched(true);
    }
  }, []);

  const handleTextChange = (text: string) => {
    setQuery(text);
    setSelected(null);
    setSearched(false);
    if (debounceRef.current) clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(() => fetchPredictions(text), 300);
  };

  const handleSelect = (prediction: Prediction) => {
    Keyboard.dismiss();
    setQuery(prediction.mainText + (prediction.secondaryText ? ', ' + prediction.secondaryText : ''));
    setPredictions([]);

    const result = nominatimResults.current.find(
      (r) => String(r.place_id) === prediction.placeId
    );

    if (result) {
      const loc = extractLocation(result);
      setSelected({
        city: loc.city || prediction.mainText,
        state: loc.state,
        neighborhood: loc.neighborhood,
        borough: loc.borough,
        lat: loc.lat,
        lng: loc.lng,
      });
    } else {
      setSelected({
        city: prediction.mainText,
        state: prediction.secondaryText.replace(/, USA$/i, '').trim(),
        neighborhood: '',
        lat: 0,
        lng: 0,
      });
    }
  };

  const handleNext = () => {
    // Option A: User selected from dropdown — best case
    if (selected) {
      onLocationSelect({
        city: selected.city,
        state: selected.state,
        neighborhood: selected.neighborhood || undefined,
        borough: selected.borough || undefined,
        lat: selected.lat,
        lng: selected.lng,
      });
      return;
    }

    const trimmed = query.trim();

    // Option B: "City, State" format (e.g. "Brooklyn, NY")
    const parts = trimmed.split(',').map(styles => styles.trim());
    if (parts.length >= 2 && parts[0].length >= 2 && parts[1].length >= 1) {
      onLocationSelect({
        city: parts[0],
        state: parts[1],
        lat: 0,
        lng: 0,
      });
      return;
    }

    // Option C: Search is broken — accept any text 2+ chars
    // Don't trap the user on this screen if the API is down
    if (searchFailed && trimmed.length >= 2) {
      onLocationSelect({
        city: trimmed,
        state: '',
        lat: 0,
        lng: 0,
      });
      return;
    }

    // Option D: ZIP code
    if (/^\d{5}$/.test(trimmed)) {
      if (searchFailed) {
        onLocationSelect({
          city: trimmed,
          state: '',
          lat: 0,
          lng: 0,
        });
      } else {
        showAlert({
          title: 'Select from results',
          message: 'Please wait for search results and select your location, or type "City, State" (e.g. "Brooklyn, NY").',
        });
      }
      return;
    }

    if (trimmed.length < 2) {
      showAlert({ title: 'Enter a location', message: 'Please type a city, neighborhood, or ZIP code.' });
    } else {
      showAlert({
        title: 'Add your state',
        message: 'Try entering as "City, State" (e.g. "Brooklyn, NY") for best results.',
      });
    }
  };

  const handleClear = () => {
    setQuery('');
    setSelected(null);
    setPredictions([]);
    setError(null);
    setSearched(false);
    setSearchFailed(false);
    inputRef.current?.focus();
  };

  const selectedDisplay = selected
    ? selected.neighborhood
      ? `${selected.neighborhood}, ${selected.city}, ${selected.state}`
      : `${selected.city}${selected.state ? `, ${selected.state}` : ''}`
    : '';

  // Next button enabled if: something selected, OR 2+ chars typed
  const nextDisabled = !selected && query.trim().length < 2;

  return (
    <View style={styles.container}>
      <Text style={styles.headline}>{headlines[accountType]}</Text>
      <Text style={styles.subtitle}>
        Search by city, neighborhood, or ZIP code
      </Text>

      <View style={styles.autocompleteWrap}>
        <View style={styles.inputContainer}>
          <TextInput
            ref={inputRef}
            style={styles.input}
            value={query}
            onChangeText={handleTextChange}
            placeholder="e.g. Brooklyn, NY or 11222"
            placeholderTextColor="rgba(255,255,255,0.35)"
            returnKeyType="search"
            autoCorrect={false}
            autoFocus
          />
          {loading ? (
            <ActivityIndicator style={styles.inputIcon} color="#ff6b5b" size="small" />
          ) : query.length > 0 ? (
            <Pressable onPress={handleClear} hitSlop={8} style={styles.inputIcon}>
              <Feather name="x" size={16} color="rgba(255,255,255,0.4)" />
            </Pressable>
          ) : null}
        </View>

        {predictions.length > 0 ? (
          <View style={styles.listView}>
            {predictions.map(item => (
              <Pressable
                key={item.placeId}
                style={styles.row}
                onPress={() => handleSelect(item)}
              >
                <Text style={styles.mainText}>{item.mainText}</Text>
                <Text style={styles.secondaryText}>{item.secondaryText}</Text>
              </Pressable>
            ))}
          </View>
        ) : null}
      </View>

      {loading ? (
        <View style={styles.searchingRow}>
          <ActivityIndicator size="small" color="#ff6b5b" />
          <Text style={styles.searchingText}>Searching...</Text>
        </View>
      ) : null}

      {error ? (
        <Text style={styles.errorText}>{error}</Text>
      ) : null}

      {!loading && !error && searched && query.length >= 2 && predictions.length === 0 && !selected ? (
        <Text style={styles.hintText}>No results found. Try a different search or type "City, State".</Text>
      ) : null}

      {!loading && !error && !searched && query.length > 0 && query.length < 2 ? (
        <Text style={styles.hintText}>Type at least 2 characters</Text>
      ) : null}

      {selected ? (
        <View style={styles.selectedCard}>
          <View style={styles.selectedInfo}>
            <Feather name="map-pin" size={18} color="#ff6b5b" />
            <Text style={styles.selectedText}>{selectedDisplay}</Text>
          </View>
          <Pressable onPress={handleClear} hitSlop={8}>
            <Feather name="x" size={18} color="rgba(255,255,255,0.4)" />
          </Pressable>
        </View>
      ) : !error && !loading && !searched ? (
        <View style={styles.hintContainer}>
          <Feather name="info" size={14} color="rgba(255,255,255,0.3)" />
          <Text style={styles.hintInfoText}>
            Select a suggestion, or type "City, State" and tap Next
          </Text>
        </View>
      ) : null}

      <Pressable
        style={[styles.nextButton, nextDisabled ? styles.nextButtonDisabled : null]}
        onPress={handleNext}
        disabled={nextDisabled}
      >
        <Text style={styles.nextButtonText}>Next</Text>
      </Pressable>
    </View>
  );
};

const createStyles = (theme: any) => StyleSheet.create({
  container: {
    flex: 1,
    paddingHorizontal: 24,
    paddingTop: 8,
    backgroundColor: theme.background,
  },
  headline: {
    fontSize: 26,
    fontWeight: '800',
    color: theme.text,
    letterSpacing: -0.5,
    marginBottom: 4,
    textAlign: 'center',
  },
  subtitle: {
    fontSize: 14,
    color: 'rgba(255,255,255,0.55)',
    textAlign: 'center',
    marginBottom: 24,
  },
  autocompleteWrap: {
    zIndex: 100,
  },
  inputContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(255,255,255,0.07)',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.12)',
    paddingHorizontal: 16,
  },
  input: {
    flex: 1,
    fontSize: 16,
    color: theme.text,
    paddingVertical: 14,
    height: 52,
    ...(Platform.OS === 'web' ? { outlineStyle: 'none' as any } : {}),
  },
  inputIcon: {
    marginLeft: 8,
  },
  listView: {
    backgroundColor: 'rgba(30,30,30,0.98)',
    borderRadius: 14,
    marginTop: 6,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.1)',
    maxHeight: 300,
    overflow: 'hidden',
    ...(Platform.OS === 'web' ? { zIndex: 1000 } : {}),
  },
  row: {
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: 'rgba(255,255,255,0.06)',
  },
  mainText: {
    color: 'rgba(255,255,255,0.85)',
    fontSize: 15,
    fontWeight: '600',
  },
  secondaryText: {
    color: 'rgba(255,255,255,0.45)',
    fontSize: 13,
    marginTop: 2,
  },
  searchingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 12,
    justifyContent: 'center',
  },
  searchingText: {
    fontSize: 13,
    color: 'rgba(255,255,255,0.5)',
  },
  errorText: {
    fontSize: 13,
    color: '#F59E0B',
    marginTop: 10,
    textAlign: 'center',
  },
  hintText: {
    fontSize: 13,
    color: 'rgba(255,255,255,0.35)',
    marginTop: 10,
    textAlign: 'center',
  },
  selectedCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: 'rgba(255,107,91,0.1)',
    borderWidth: 1,
    borderColor: 'rgba(255,107,91,0.3)',
    borderRadius: 14,
    paddingVertical: 14,
    paddingHorizontal: 16,
    marginTop: 16,
  },
  selectedInfo: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    flex: 1,
  },
  selectedText: {
    fontSize: 15,
    fontWeight: '600',
    color: '#ff6b5b',
    flex: 1,
  },
  hintContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    justifyContent: 'center',
    marginTop: 24,
  },
  hintInfoText: {
    fontSize: 13,
    color: 'rgba(255,255,255,0.3)',
  },
  nextButton: {
    backgroundColor: '#ff6b5b',
    borderRadius: 14,
    paddingVertical: 16,
    alignItems: 'center',
    marginTop: 24,
  },
  nextButtonDisabled: {
    opacity: 0.4,
  },
  nextButtonText: {
    fontSize: 16,
    fontWeight: '700',
    color: theme.text,
  },
});
