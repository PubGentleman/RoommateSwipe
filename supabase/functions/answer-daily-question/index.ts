import { serve } from 'https://deno.land/std@0.168.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

serve(async (req) => {
  const corsHeaders = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  };

  if (req.method === 'OPTIONS') return new Response(null, { headers: corsHeaders });

  try {
    const supabase = createClient(
      Deno.env.get('SUPABASE_URL')!,
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
    );

    const authHeader = req.headers.get('Authorization');
    if (!authHeader) return new Response(JSON.stringify({ error: 'Missing authorization' }), { status: 401, headers: corsHeaders });
    const { data: { user } } = await supabase.auth.getUser(authHeader.replace('Bearer ', ''));
    if (!user) return new Response(JSON.stringify({ error: 'Unauthorized' }), { status: 401, headers: corsHeaders });

    const { questionId, selectedValue } = await req.json();
    if (!questionId || !selectedValue) {
      return new Response(JSON.stringify({ error: 'Missing questionId or selectedValue' }), { status: 400, headers: corsHeaders });
    }

    const { data: question } = await supabase
      .from('daily_questions')
      .select('*')
      .eq('id', questionId)
      .eq('user_id', user.id)
      .is('selected_value', null)
      .single();

    if (!question) {
      return new Response(JSON.stringify({ error: 'Question not found or already answered' }), { status: 404, headers: corsHeaders });
    }

    const validValues = (question.options as any[]).map((o: any) => o.value);
    if (!validValues.includes(selectedValue)) {
      return new Response(JSON.stringify({ error: 'Invalid answer value' }), { status: 400, headers: corsHeaders });
    }

    const { error: updateError } = await supabase
      .from('daily_questions')
      .update({
        selected_value: selectedValue,
        answered_at: new Date().toISOString(),
        used_in_matching: true,
      })
      .eq('id', questionId)
      .eq('user_id', user.id);

    if (updateError) throw updateError;

    // Dec 7 2026 (fix-everything item 4): the answer is stored on daily_questions (above) and nowhere else.
    // Removed: (a) the user_ai_memory insert: prod has no memory_text / memory_type columns, so it failed on every answer,
    // and a free-text copy of the answer is not needed (data minimisation); (b) the profiles.personality_answers merge:
    // that column does not exist in prod either (the select/update were silent no-ops).

    return new Response(JSON.stringify({ success: true }), {
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });

  } catch (error) {
    console.error('answer-daily-question error:', error);
    return new Response(JSON.stringify({ error: error.message }), {
      status: 500,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }
});
