import { HAIKU_MODEL } from '../_shared/models.ts';
import { serve } from 'https://deno.land/std@0.168.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import Anthropic from 'https://esm.sh/@anthropic-ai/sdk@0.24.0';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

interface CrimeSummary {
  total: number;
  categories: Record<string, number>;
  period: string;
}

async function fetchNYCCrimeData(lat: number, lng: number): Promise<CrimeSummary | null> {
  try {
    const ninetyDaysAgo = new Date(Date.now() - 90 * 24 * 60 * 60 * 1000);
    const dateStr = ninetyDaysAgo.toISOString().split('T')[0];
    const url = `https://data.cityofnewyork.us/resource/5uac-w243.json?$where=within_circle(latitude,longitude,${lat},${lng},500) AND cmplnt_fr_dt > '${dateStr}'&$limit=200`;
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 8000);
    const res = await fetch(url, { signal: controller.signal });
    clearTimeout(timeout);
    if (!res.ok) return null;
    const data = await res.json();
    if (!Array.isArray(data) || data.length === 0) return null;
    const categories: Record<string, number> = {};
    for (const incident of data) {
      const cat = incident.ofns_desc || incident.pd_desc || 'Other';
      const normalized = cat.charAt(0).toUpperCase() + cat.slice(1).toLowerCase();
      categories[normalized] = (categories[normalized] || 0) + 1;
    }
    return { total: data.length, categories, period: '90 days' };
  } catch (err) {
    console.error('[neighborhood-chat] NYC crime data fetch failed:', err);
    return null;
  }
}

async function fetchWalkScore(address: string, lat: number, lng: number): Promise<{ walk: number | null; transit: number | null; bike: number | null } | null> {
  try {
    const wsKey = Deno.env.get('WALKSCORE_API_KEY');
    if (!wsKey) return null;
    const url = `https://api.walkscore.com/score?format=json&address=${encodeURIComponent(address)}&lat=${lat}&lon=${lng}&transit=1&bike=1&wsapikey=${wsKey}`;
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 8000);
    const res = await fetch(url, { signal: controller.signal });
    clearTimeout(timeout);
    if (!res.ok) return null;
    const data = await res.json();
    return {
      walk: data.walkscore ?? null,
      transit: data.transit?.score ?? null,
      bike: data.bike?.score ?? null,
    };
  } catch (err) {
    console.error('[neighborhood-chat] Walk Score fetch failed:', err);
    return null;
  }
}

async function fetchOverpassAmenities(lat: number, lng: number): Promise<{
  transitStops: number;
  restaurants: number;
  grocery: { name: string; distance: number }[];
  parks: number;
  cafes: number;
  laundromats: number;
} | null> {
  try {
    const latStr = lat.toFixed(6);
    const lngStr = lng.toFixed(6);
    const query = `[out:json][timeout:10];(node["amenity"="subway_entrance"](around:800,${latStr},${lngStr});node["highway"="bus_stop"](around:800,${latStr},${lngStr});node["amenity"="bus_station"](around:800,${latStr},${lngStr});node["railway"="station"](around:800,${latStr},${lngStr});node["amenity"="restaurant"](around:500,${latStr},${lngStr});node["amenity"="cafe"](around:500,${latStr},${lngStr});node["amenity"="supermarket"](around:800,${latStr},${lngStr});node["shop"="supermarket"](around:800,${latStr},${lngStr});node["amenity"="laundry"](around:500,${latStr},${lngStr});node["shop"="laundry"](around:500,${latStr},${lngStr});node["leisure"="park"](around:500,${latStr},${lngStr}););out body;`;
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 10000);
    const res = await fetch('https://overpass-api.de/api/interpreter', {
      method: 'POST',
      body: `data=${encodeURIComponent(query)}`,
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      signal: controller.signal,
    });
    clearTimeout(timeout);
    if (!res.ok) return null;
    const data = await res.json();
    const elements = data.elements || [];
    let transitStops = 0;
    let restaurants = 0;
    let cafes = 0;
    let parks = 0;
    let laundromats = 0;
    const groceryList: { name: string; distance: number }[] = [];
    for (const el of elements) {
      const tags = el.tags || {};
      const amenity = tags.amenity || '';
      const shop = tags.shop || '';
      const leisure = tags.leisure || '';
      const highway = tags.highway || '';
      const railway = tags.railway || '';
      if (amenity === 'subway_entrance' || highway === 'bus_stop' || amenity === 'bus_station' || railway === 'station') transitStops++;
      else if (amenity === 'restaurant') restaurants++;
      else if (amenity === 'cafe') cafes++;
      else if (leisure === 'park') parks++;
      else if (amenity === 'laundry' || shop === 'laundry') laundromats++;
      else if (amenity === 'supermarket' || shop === 'supermarket') {
        const dLat = (el.lat - lat) * 111320;
        const dLng = (el.lon - lng) * 111320 * Math.cos(lat * Math.PI / 180);
        const dist = Math.round(Math.sqrt(dLat * dLat + dLng * dLng));
        groceryList.push({ name: tags.name || 'Grocery store', distance: dist });
      }
    }
    groceryList.sort((a, b) => a.distance - b.distance);
    return { transitStops, restaurants, cafes, grocery: groceryList.slice(0, 3), parks, laundromats };
  } catch (err) {
    console.error('[neighborhood-chat] Overpass amenities fetch failed:', err);
    return null;
  }
}

function detectCommuteDestination(question: string): string | null {
  const patterns = [
    /commute\s+to\s+(.+?)(?:\?|$|\.|\!)/i,
    /how\s+(?:long|far)\s+(?:is\s+it\s+)?(?:to\s+(?:get\s+to\s+)?|from\s+here\s+to\s+)(.+?)(?:\?|$|\.|\!)/i,
    /(?:get|travel|go|drive|walk|bike|take)\s+to\s+(.+?)(?:\?|$|\.|\!)/i,
    /(?:directions?\s+to|distance\s+to|time\s+to)\s+(.+?)(?:\?|$|\.|\!)/i,
    /how\s+(?:do\s+i|would\s+i|can\s+i)\s+get\s+to\s+(.+?)(?:\?|$|\.|\!)/i,
    /commute\s+(?:from\s+here\s+)?(?:to|like\s+to)\s+(.+?)(?:\?|$|\.|\!)/i,
  ];

  for (const pattern of patterns) {
    const match = question.match(pattern);
    if (match && match[1]) {
      const dest = match[1].trim().replace(/\s+/g, ' ');
      if (dest.length > 2 && dest.length < 200) return dest;
    }
  }
  return null;
}

interface CommuteResult {
  transit?: { duration: string; summary: string };
  driving?: { duration: string; distance: string };
  walking?: { duration: string; distance: string };
}

function formatDuration(seconds: number): string {
  const hrs = Math.floor(seconds / 3600);
  const mins = Math.round((seconds % 3600) / 60);
  if (hrs > 0) return `${hrs} hr ${mins} min`;
  return `${mins} min`;
}

function formatDistance(meters: number): string {
  const miles = meters / 1609.344;
  return miles < 0.1 ? '< 0.1 mi' : `${miles.toFixed(1)} mi`;
}

async function fetchCommuteInfo(
  originLat: number,
  originLng: number,
  destination: string,
  cityHint: string,
): Promise<CommuteResult | null> {
  const gmapsKey = Deno.env.get('GOOGLE_MAPS_API_KEY');
  if (!gmapsKey) return null;

  const destQuery = destination.toLowerCase().includes(cityHint.toLowerCase())
    ? destination
    : `${destination}, ${cityHint}`;

  const originObj = { location: { latLng: { latitude: originLat, longitude: originLng } } };
  const destinationObj = { address: destQuery };

  const modes: Array<{ travel: string; key: 'transit' | 'driving' | 'walking'; fields: string }> = [
    {
      travel: 'TRANSIT',
      key: 'transit',
      fields: 'routes.duration,routes.distanceMeters,routes.legs.steps.transitDetails.transitLine',
    },
    {
      travel: 'DRIVE',
      key: 'driving',
      fields: 'routes.duration,routes.distanceMeters',
    },
    {
      travel: 'WALK',
      key: 'walking',
      fields: 'routes.duration,routes.distanceMeters',
    },
  ];

  const result: CommuteResult = {};

  const fetches = modes.map(async ({ travel, key, fields }) => {
    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 8000);
      const res = await fetch('https://routes.googleapis.com/directions/v2:computeRoutes', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Goog-Api-Key': gmapsKey,
          'X-Goog-FieldMask': fields,
        },
        body: JSON.stringify({
          origin: originObj,
          destination: destinationObj,
          travelMode: travel,
        }),
        signal: controller.signal,
      });
      clearTimeout(timeout);
      if (!res.ok) return;
      const data = await res.json();
      if (!data.routes?.length) return;

      const route = data.routes[0];
      const durationSec = parseInt(route.duration?.replace('s', '') || '0', 10);
      const distMeters = route.distanceMeters || 0;

      if (key === 'transit') {
        const legs = route.legs || [];
        const transitLines: string[] = [];
        for (const leg of legs) {
          for (const step of (leg.steps || [])) {
            const tl = step.transitDetails?.transitLine;
            if (tl) {
              const name = tl.nameShort || tl.name || '';
              const vehicle = tl.vehicle?.type || '';
              const label = vehicle === 'SUBWAY' ? 'Subway' : vehicle === 'BUS' ? 'Bus' : vehicle;
              transitLines.push(`${label} ${name}`.trim());
            }
          }
        }
        const unique = [...new Set(transitLines)];
        const summary = unique.length > 0
          ? `Via ${unique.join(' then ')}`
          : 'Public transit';
        result.transit = { duration: formatDuration(durationSec), summary };
      } else if (key === 'driving') {
        result.driving = { duration: formatDuration(durationSec), distance: formatDistance(distMeters) };
      } else {
        result.walking = { duration: formatDuration(durationSec), distance: formatDistance(distMeters) };
      }
    } catch (err) {
      console.error(`[neighborhood-chat] ${key} routes failed:`, err);
    }
  });

  await Promise.all(fetches);

  if (!result.transit && !result.driving && !result.walking) return null;
  return result;
}

function isNYCArea(city: string, state: string, lat: number, lng: number): boolean {
  const cityLower = (city || '').toLowerCase();
  const stateLower = (state || '').toLowerCase();
  if (stateLower === 'ny' || stateLower === 'new york') {
    if (cityLower.includes('new york') || cityLower.includes('brooklyn') ||
        cityLower.includes('queens') || cityLower.includes('bronx') ||
        cityLower.includes('manhattan') || cityLower.includes('staten island')) {
      return true;
    }
  }
  if (lat >= 40.4 && lat <= 40.95 && lng >= -74.3 && lng <= -73.7) return true;
  return false;
}

function buildDataContext(
  crime: CrimeSummary | null,
  walkScores: { walk: number | null; transit: number | null; bike: number | null } | null,
  amenities: Awaited<ReturnType<typeof fetchOverpassAmenities>>,
  isNYC: boolean,
): string {
  const sections: string[] = [];

  if (walkScores) {
    const parts: string[] = [];
    if (walkScores.walk !== null) parts.push(`Walk Score: ${walkScores.walk}/100`);
    if (walkScores.transit !== null) parts.push(`Transit Score: ${walkScores.transit}/100`);
    if (walkScores.bike !== null) parts.push(`Bike Score: ${walkScores.bike}/100`);
    if (parts.length > 0) sections.push(parts.join(' | '));
  }

  if (crime) {
    const topCats = Object.entries(crime.categories)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 5)
      .map(([cat, count]) => `${cat}: ${count}`)
      .join(', ');
    sections.push(`Crime incidents within 500m (last ${crime.period}): ${crime.total} total. Top categories: ${topCats}`);
  } else if (isNYC) {
    sections.push('Crime data: No incidents found within 500m in the last 90 days, or data temporarily unavailable.');
  }

  if (amenities) {
    const parts: string[] = [];
    if (amenities.transitStops > 0) parts.push(`Transit stops nearby: ${amenities.transitStops}`);
    if (amenities.restaurants > 0) parts.push(`Restaurants within walking distance: ${amenities.restaurants}`);
    if (amenities.cafes > 0) parts.push(`Cafes nearby: ${amenities.cafes}`);
    if (amenities.parks > 0) parts.push(`Parks nearby: ${amenities.parks}`);
    if (amenities.laundromats > 0) parts.push(`Laundromats nearby: ${amenities.laundromats}`);
    if (amenities.grocery.length > 0) {
      const nearest = amenities.grocery[0];
      parts.push(`Nearest grocery: ${nearest.name} (~${nearest.distance}m away)`);
    }
    if (parts.length > 0) sections.push(parts.join('\n'));
  }

  if (sections.length === 0) {
    return '';
  }

  return sections.join('\n\n');
}

async function fetchPreSeededData(supabase: any, neighborhoodName: string): Promise<string | null> {
  if (!neighborhoodName) return null;

  try {
    let { data } = await supabase
      .from('neighborhood_data')
      .select('*')
      .ilike('neighborhood', neighborhoodName.trim())
      .limit(1)
      .maybeSingle();

    if (!data) {
      const result = await supabase
        .from('neighborhood_data')
        .select('*')
        .ilike('neighborhood', `%${neighborhoodName.trim()}%`)
        .limit(1)
        .maybeSingle();
      data = result.data;
    }

    if (!data) return null;

    const lines: string[] = [];

    if (data.safety_score !== null) {
      lines.push(`SAFETY DATA:`);
      lines.push(`Safety score: ${data.safety_score}/100`);
      if (data.safety_summary) lines.push(`Summary: ${data.safety_summary}`);
      if (data.safety_tips) lines.push(`Safety tips: ${data.safety_tips}`);
      if (data.total_incidents_yearly) lines.push(`Annual incidents: ${data.total_incidents_yearly}`);
      if (data.violent_crime_count !== null) lines.push(`Violent crimes (annual): ${data.violent_crime_count}`);
      if (data.property_crime_count !== null) lines.push(`Property crimes (annual): ${data.property_crime_count}`);
      if (data.crime_trend) lines.push(`Crime trend: ${data.crime_trend} (${data.crime_trend_percent > 0 ? '+' : ''}${data.crime_trend_percent}% YoY)`);
      if (data.comparison_to_borough_avg !== null) lines.push(`Compared to borough average: ${data.comparison_to_borough_avg > 0 ? '+' : ''}${data.comparison_to_borough_avg}%`);
    }

    if (data.transit_score !== null || data.nearby_subway_lines?.length) {
      lines.push(`\nTRANSIT DATA:`);
      if (data.transit_score !== null) lines.push(`Transit score: ${data.transit_score}/100`);
      if (data.transit_summary) lines.push(`Transit: ${data.transit_summary}`);
      if (data.nearby_subway_lines?.length) lines.push(`Subway lines: ${data.nearby_subway_lines.join(', ')}`);
      if (data.subway_stations?.length) lines.push(`Stations: ${data.subway_stations.join(', ')}`);
      if (data.avg_commute_midtown_min) lines.push(`Commute to Midtown: ~${data.avg_commute_midtown_min} min`);
      if (data.avg_commute_downtown_min) lines.push(`Commute to Downtown: ~${data.avg_commute_downtown_min} min`);
      if (data.bus_lines?.length) lines.push(`Bus lines: ${data.bus_lines.join(', ')}`);
    }

    if (data.walkability_score !== null) {
      lines.push(`\nWALKABILITY: ${data.walkability_score}/100`);
    }

    if (data.grocery_stores?.length || data.parks?.length || data.gyms?.length) {
      lines.push(`\nNEARBY AMENITIES:`);
      if (data.grocery_stores?.length) lines.push(`Grocery: ${data.grocery_stores.join(', ')}`);
      if (data.parks?.length) lines.push(`Parks: ${data.parks.join(', ')}`);
      if (data.gyms?.length) lines.push(`Gyms: ${data.gyms.join(', ')}`);
      if (data.laundromats) lines.push(`Laundromats: ${data.laundromats}`);
      if (data.coffee_shops) lines.push(`Coffee shops: ${data.coffee_shops}`);
    }

    if (data.nightlife_rating || data.restaurant_density) {
      lines.push(`\nNIGHTLIFE & DINING:`);
      if (data.nightlife_rating) lines.push(`Nightlife rating: ${data.nightlife_rating}/5`);
      if (data.restaurant_density) lines.push(`Restaurant density: ${data.restaurant_density}`);
    }

    if (data.vibe_summary || data.vibe_tags?.length) {
      lines.push(`\nVIBE:`);
      if (data.vibe_tags?.length) lines.push(`Tags: ${data.vibe_tags.join(', ')}`);
      if (data.vibe_summary) lines.push(`${data.vibe_summary}`);
      if (data.noise_level) lines.push(`Noise level: ${data.noise_level}`);
      if (data.avg_age_range) lines.push(`Typical age range: ${data.avg_age_range}`);
    }

    if (data.median_rent_1br || data.median_rent_2br) {
      lines.push(`\nMEDIAN RENTS:`);
      if (data.median_rent_1br) lines.push(`1BR: $${data.median_rent_1br}/mo`);
      if (data.median_rent_2br) lines.push(`2BR: $${data.median_rent_2br}/mo`);
      if (data.median_rent_3br) lines.push(`3BR: $${data.median_rent_3br}/mo`);
    }

    return lines.join('\n');
  } catch (err) {
    console.error('[neighborhood-chat] Pre-seeded data fetch failed:', err);
    return null;
  }
}

serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: corsHeaders });

  try {
    const supabase = createClient(
      Deno.env.get('SUPABASE_URL')!,
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
    );

    const authHeader = req.headers.get('Authorization')!;
    const { data: { user } } = await supabase.auth.getUser(authHeader.replace('Bearer ', ''));
    if (!user) {
      return new Response(JSON.stringify({ error: 'Unauthorized' }), {
        status: 401,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const { question, neighborhood, city, listingId, conversationHistory, commuteAddress } = await req.json();

    if (!question || typeof question !== 'string') {
      return new Response(JSON.stringify({
        reply: 'Could you rephrase your question? I want to make sure I give you accurate info.',
      }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    let listingContext = '';
    let neighborhoodName = neighborhood || '';
    let cityName = city || '';
    let lat: number | null = null;
    let lng: number | null = null;
    let fullAddress = '';

    if (listingId) {
      const { data: listing } = await supabase
        .from('listings')
        .select('address, city, state, zip, neighborhood, rent, bedrooms, bathrooms, title, lat, lng')
        .eq('id', listingId)
        .single();

      if (listing) {
        neighborhoodName = neighborhoodName || listing.neighborhood || listing.city || '';
        cityName = listing.city || cityName || '';
        lat = listing.lat;
        lng = listing.lng;
        fullAddress = `${listing.address}, ${listing.city}, ${listing.state} ${listing.zip}`;
        listingContext = `LISTING: ${listing.title || fullAddress}
Address: ${fullAddress}
Neighborhood: ${neighborhoodName}
Rent: $${listing.rent}/mo | ${listing.bedrooms}bd/${listing.bathrooms}ba`;
      }
    }

    const preSeededData = await fetchPreSeededData(supabase, neighborhoodName);

    const commuteDestination = detectCommuteDestination(question);
    const effectiveCommuteDest = commuteDestination || commuteAddress || '';
    let commuteData: CommuteResult | null = null;
    let commuteDestLabel = '';

    let liveDataContext = '';
    if (lat && lng) {
      const nyc = isNYCArea(cityName, '', lat, lng);

      try {
        const fetchPromises: Promise<any>[] = [
          nyc ? fetchNYCCrimeData(lat, lng).catch(() => null) : Promise.resolve(null),
          fetchWalkScore(fullAddress || `${neighborhoodName}, ${cityName}`, lat, lng).catch(() => null),
          fetchOverpassAmenities(lat, lng).catch(() => null),
        ];

        if (effectiveCommuteDest) {
          fetchPromises.push(
            fetchCommuteInfo(lat, lng, effectiveCommuteDest, cityName || 'New York').catch(() => null)
          );
        }

        const results = await Promise.all(fetchPromises);
        const [crimeData, walkScores, amenities] = results;
        liveDataContext = buildDataContext(crimeData, walkScores, amenities, nyc);

        if (effectiveCommuteDest && results[3]) {
          commuteData = results[3];
          commuteDestLabel = commuteDestination || `your work/school (${commuteAddress})`;
        }
      } catch (err) {
        console.error('[neighborhood-chat] Live data fetch failed:', err);
      }
    }

    let commuteContext = '';
    if (commuteData && commuteDestLabel) {
      const parts: string[] = [`\nCOMMUTE DATA (from this listing to ${commuteDestLabel}):`];
      if (commuteData.transit) {
        parts.push(`Public Transit: ${commuteData.transit.duration} — ${commuteData.transit.summary}`);
      }
      if (commuteData.driving) {
        parts.push(`Driving: ${commuteData.driving.duration} (${commuteData.driving.distance})`);
      }
      if (commuteData.walking) {
        parts.push(`Walking: ${commuteData.walking.duration} (${commuteData.walking.distance})`);
      }
      commuteContext = parts.join('\n');
    }

    let dataContext: string;
    if (preSeededData && liveDataContext && liveDataContext !== 'No real-time neighborhood data available for this area.' && liveDataContext !== 'Limited neighborhood data available for this area.') {
      dataContext = `PRE-SEEDED NEIGHBORHOOD DATA:\n${preSeededData}\n\nLIVE DATA (last 90 days):\n${liveDataContext}`;
    } else if (preSeededData) {
      dataContext = preSeededData;
    } else if (liveDataContext) {
      dataContext = liveDataContext;
    } else {
      dataContext = 'Limited neighborhood data available. Give honest answers based on general knowledge of this NYC neighborhood.';
    }

    if (commuteContext) {
      dataContext += '\n' + commuteContext;
    }

    const apiKey = Deno.env.get('ANTHROPIC_API_KEY');
    if (!apiKey) {
      return new Response(JSON.stringify({
        reply: `Based on available data for ${neighborhoodName || 'this area'}: ${dataContext.split('\n')[0]}. For more specific details, try asking again shortly.`,
      }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const systemPrompt = `You are Pi, a neighborhood expert for Rhome, a rental housing app.
You answer questions about ${neighborhoodName || 'this neighborhood'}${cityName ? ` in ${cityName}` : ''}.

${listingContext}

REAL DATA ABOUT THIS AREA:
${dataContext}

RULES:
- ALWAYS give a direct, specific answer to the user's question — never deflect with "I'd need more data"
- Reference actual numbers, scores, and place names from the data above
- If safety data is available (safety score, crime stats, crime trend), USE IT to answer safety questions directly. Give the score, summarize incidents, mention the trend, and share safety tips.
- If crime data shows low numbers, say it's relatively safe. If high, be honest but constructive (mention the trend direction, compare to borough average if available)
- For "is it safe at night?" specifically: use the safety score, violent crime count, crime trend, and safety tips to give a direct answer. Don't dodge this question.
- NEVER say "check local forums", "I'd need more data", "visit the area", or "look it up online"
- NEVER say "I don't have data" when data IS provided above — read and use it
- If Walk Score is available, reference it to characterize walkability
- For areas where specific data isn't available, give your best informed answer based on the neighborhood characteristics shown, and be upfront about what you're inferring vs what the data shows
- Keep it conversational and concise — 3-5 sentences unless more detail is genuinely needed
- Be honest about tradeoffs — don't sugarcoat but don't sensationalize either
- If COMMUTE DATA is provided, present all available travel modes (transit, driving, walking) with their times and routes. Lead with transit if available since most renters rely on it. Mention the specific subway/bus lines when included.
- For commute questions without specific destination data, use the transit score, nearby subway lines, and pre-seeded commute times (to Midtown/Downtown) to give a helpful general answer`;

    try {
      const anthropic = new Anthropic({ apiKey });

      const messages: { role: 'user' | 'assistant'; content: string }[] = [
        ...(conversationHistory || []),
        { role: 'user', content: question },
      ];

      const response = await anthropic.messages.create({
        model: HAIKU_MODEL,
        max_tokens: 500,
        system: systemPrompt,
        messages,
      });

      const reply = response.content[0].type === 'text' ? response.content[0].text : '';

      if (!reply) {
        return new Response(JSON.stringify({
          reply: `For ${neighborhoodName || 'this area'}: ${dataContext.split('\n')[0]}. Feel free to ask me a more specific question.`,
        }), {
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }

      return new Response(JSON.stringify({ reply }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });

    } catch (claudeError) {
      console.error('[neighborhood-chat] Claude API error:', claudeError);
      return new Response(JSON.stringify({
        reply: `Based on data for ${neighborhoodName || 'this area'}: ${dataContext.split('\n')[0]}. I'm having trouble with a detailed analysis right now, but feel free to try again.`,
      }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

  } catch (error) {
    console.error('[neighborhood-chat] error:', error);
    return new Response(JSON.stringify({
      reply: 'I ran into an issue looking that up. Try asking again in a moment.',
    }), {
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }
});
