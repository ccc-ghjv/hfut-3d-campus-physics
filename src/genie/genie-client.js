import { GoogleGenAI } from '@google/genai';

/**
 * Browser WebRTC client for Genie 4 (models/genie-4) over Live Interactions API (v1beta).
 * Connects strictly using a short-lived ephemeral authToken minted server-side.
 */
export async function startGenieWorld({
  videoEl,
  interactionId,
  authToken,
  worldPrompt,
  referenceImageBase64,
  onError,
  onEnded,
}) {
  const clientAi = new GoogleGenAI({
    apiKey: authToken,
    apiVersion: 'v1beta',
  });

  const session = await clientAi.interactions.connect(interactionId, {
    transport: 'webrtc',
  });
  session.transport.setVideoElement(videoEl);

  let stopped = false;

  // Always drain server events so safety/quota/setup errors and interaction.completed surface cleanly.
  const ended = (async () => {
    try {
      for await (const event of session.receive()) {
        if (event.event_type === 'error') {
          onError?.(event.error?.message || 'Genie 4 实时世界会话出错。');
        } else if (event.event_type === 'interaction.completed') {
          onEnded?.();
        }
      }
    } catch (err) {
      if (!stopped) {
        onError?.(err instanceof Error ? err.message : String(err));
      }
    }
  })();

  // Mandatory first event: strict protobuf JSON schema (never include a "type" field inside world_prompt or reference_image).
  const setupPayload = {
    event_type: 'world_setup',
    world_prompt: { text: worldPrompt },
  };
  if (referenceImageBase64 && typeof referenceImageBase64 === 'string') {
    // Keep WebRTC DataChannel payload safely under 64 KB (~45 KB raw JPEG -> ~60 KB base64).
    const rawBytes = Math.floor((referenceImageBase64.length * 3) / 4);
    if (rawBytes > 0 && rawBytes < 45000) {
      setupPayload.reference_image = {
        mime_type: 'image/jpeg',
        data: referenceImageBase64,
      };
    }
  }

  await session.send(setupPayload);

  const sendKey = (action, input) => {
    if (stopped) return Promise.resolve();
    return session.send({ event_type: 'user_action', action, input });
  };

  let cooldownUntil = 0;
  const steerWorld = async (text) => {
    const prompt = String(text || '').trim();
    if (!prompt || stopped) return false;
    const now = Date.now();
    if (now < cooldownUntil) return false;
    cooldownUntil = now + 2000;
    for (let i = 0; i < 10; i++) {
      if (stopped) break;
      await session.send(prompt);
      await new Promise((r) => setTimeout(r, 150));
    }
    return true;
  };

  const stop = async () => {
    if (stopped) return;
    stopped = true;
    try {
      await session.complete();
      await ended;
    } catch {
      try {
        session.detach();
      } catch {
        // ignore teardown errors
      }
    }
  };

  return {
    session,
    sendKey,
    steerWorld,
    stop,
    getCooldownRemaining: () => Math.max(0, cooldownUntil - Date.now()),
  };
}
