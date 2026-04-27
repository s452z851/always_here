import { NextRequest, NextResponse } from "next/server";
import { arkFetch, isMockMode, MODELS } from "@/lib/byteplus-client";
import { generateResponseVideo, isFalMockMode } from "@/lib/fal-client";
import { type PetPersonality } from "@/lib/types";

/**
 * POST /api/pet-respond
 * Body: { userMessage: string, petName: string, petImageUrl: string, personality?: PetPersonality }
 * Returns: { responseText: string, responseZh: string, actionDescription: string, videoUrl: string | null }
 */
export async function POST(req: NextRequest) {
  try {
    const {
      userMessage,
      petName,
      petImageUrl,
      personality,
    }: {
      userMessage: string;
      petName: string;
      petImageUrl: string;
      personality?: PetPersonality;
    } = await req.json();

    if (!userMessage || !petName || !petImageUrl) {
      return NextResponse.json(
        { message: "userMessage, petName, and petImageUrl are required." },
        { status: 400 }
      );
    }

    // ── Step 1: Generate response text + action ───────────────────────────────
    let responseText: string;
    let responseZh: string;
    let actionDescription: string;

    if (isMockMode) {
      // Mock: generate varied responses based on message keywords
      const mock = mockPetResponse(userMessage, petName);
      responseText      = mock.responseText;
      responseZh        = mock.responseZh;
      actionDescription = mock.actionDescription;
    } else {
      // Real: call LLM, but never let a failure block the whole response
      try {
        const result = await generatePetResponse({ userMessage, petName, personality });
        responseText      = result.responseText;
        responseZh        = result.responseZh;
        actionDescription = result.actionDescription;
      } catch {
        // LLM failed — fall back to keyword-based mock rather than returning 500
        const mock = mockPetResponse(userMessage, petName);
        responseText      = mock.responseText;
        responseZh        = mock.responseZh;
        actionDescription = mock.actionDescription;
      }
    }

    // ── Step 2: Generate response video ──────────────────────────────────────
    let videoUrl: string | null = null;

    if (!isFalMockMode) {
      let imageReachable = true;
      if (!petImageUrl.startsWith("data:")) {
        try {
          const check = await fetch(petImageUrl, { method: "HEAD" });
          imageReachable = check.ok;
        } catch {
          imageReachable = false;
        }
      }

      // 1% 概率生成视频回应，99% 只返回文字
    if (imageReachable && Math.random() < 0.01) {
        try {
          const { videoUrl: url } = await generateResponseVideo({
            petImageUrl,
            actionDescription,
          });
          videoUrl = url;
        } catch {
          // Video is best-effort — text response still returned
        }
      }
    }

    return NextResponse.json({ responseText, responseZh, actionDescription, videoUrl });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Response generation failed.";
    return NextResponse.json({ message }, { status: 500 });
  }
}

// ---------------------------------------------------------------------------
// Seed 2.0 Pro — reason about user message + pet personality
// ---------------------------------------------------------------------------

async function generatePetResponse({
  userMessage,
  petName,
  personality,
}: {
  userMessage: string;
  petName: string;
  personality?: PetPersonality;
}): Promise<{ responseText: string; responseZh: string; actionDescription: string }> {
  const personalityContext = personality
    ? `${petName} 的性格：活跃度 ${personality.energyLevel}。性格特点：${personality.personalityTraits.join("、")}。喜欢的活动：${personality.favoriteActivities.join("、")}。独特习惯：${personality.quirks}。`
    : `${petName} 是一只深受爱护的宠物。`;

  const json = await arkFetch(
    "/chat/completions",
    {
      model: MODELS.SEED_2_LITE,
      messages: [
        {
          role: "system",
          content: `你扮演 ${petName}，一只生活在平行世界里的宠物，刚刚收到了你最爱的人的一条消息。你用行动而非语言来回应——真实、本能、充满爱意。每次回应都要根据对方说的具体内容作出不同的反应，不要套用模板。回应中绝对不能出现"主人"这个词，一律用"你"来指代对方。`,
        },
        {
          role: "user",
          content: `${personalityContext}

主人刚刚说："${userMessage}"

请根据对方说的具体内容，想象 ${petName} 会做出什么真实的、有温度的反应。

用 JSON 格式回复（不要加 markdown 代码块）：
{
  "responseZh": "<1-2句中文，第三人称，描述 ${petName} 的具体反应。要直接回应对方说的内容，有细节、有温度，不要泛泛而谈。禁止出现"主人"，用"你"代替。例如：${petName} 听到你说想它，立刻跑了过来>",
  "responseText": "<英文版，1句，第三人称，同样针对具体内容>",
  "actionDescription": "<给视频生成用的动作描述，10-20个英文单词，现在进行时，具体生动的身体动作>"
}`,
        },
      ],
      max_tokens: 300,
    },
    20_000
  ) as { choices?: Array<{ message?: { content?: string } }> };

  const raw = json.choices?.[0]?.message?.content ?? "{}";
  const parsed = JSON.parse(
    raw.replace(/```json?\n?/g, "").replace(/```/g, "").trim()
  ) as { responseText?: string; responseZh?: string; actionDescription?: string };

  if (!parsed.responseZh && !parsed.responseText) {
    throw new Error("LLM returned empty response");
  }

  return {
    responseText:      parsed.responseText      ?? `${petName} comes bounding toward you`,
    responseZh:        parsed.responseZh        ?? `${petName} 听到你说的话，立刻跑了过来`,
    actionDescription: parsed.actionDescription ?? "bounding forward joyfully, ears flying, tail streaming behind",
  };
}

// ---------------------------------------------------------------------------
// Keyword-based mock — varied responses without calling the LLM
// ---------------------------------------------------------------------------

function mockPetResponse(
  userMessage: string,
  petName: string
): { responseText: string; responseZh: string; actionDescription: string } {
  const msg = userMessage.toLowerCase();

  if (/在干嘛|干什么|在做什么|doing|up to/.test(msg)) {
    const activities = [
      {
        responseZh: `${petName} 正趴在草地上晒太阳，耳朵竖着，盯着远处的一只蝴蝶发呆。`,
        responseText: `${petName} is sprawled in the warm grass, ears perked, watching a distant butterfly in a happy trance.`,
        actionDescription: "lying in warm grass, ears twitching, gaze following a butterfly drifting past",
      },
      {
        responseZh: `${petName} 在追一根树枝——自己扔出去，然后飞奔过去把它捡回来，乐此不疲。`,
        responseText: `${petName} is playing fetch alone, tossing a stick and sprinting back to retrieve it, over and over.`,
        actionDescription: "sprinting full speed to retrieve a stick, skidding to stop, then trotting back proudly",
      },
      {
        responseZh: `${petName} 刚在河边喝完水，站起来抖了抖身子，准备去探索那片没去过的草丛。`,
        responseText: `${petName} just finished drinking from the stream and is shaking off, ready to explore an uncharted patch of reeds.`,
        actionDescription: "shaking water from fur, then trotting curiously toward tall grass with nose low",
      },
    ];
    return activities[Math.floor(Math.random() * activities.length)];
  }

  if (/在哪|哪里|where/.test(msg)) {
    return {
      responseZh: `${petName} 正趴在最喜欢的那个角落，听到你的声音，耳朵立刻竖了起来。`,
      responseText: `${petName} is lying in their favourite corner, ears perking up at the sound of your voice.`,
      actionDescription: "lying down then suddenly lifting head with ears pricked, tail beginning to wag",
    };
  }
  if (/想你|想念|miss/.test(msg)) {
    return {
      responseZh: `${petName} 也想你。它把鼻子贴在地上，闻着你留下的气味，尾巴轻轻摇着。`,
      responseText: `${petName} misses you too — pressing their nose to the ground, catching the lingering scent of you.`,
      actionDescription: "nose pressed to ground sniffing slowly, tail wagging in a gentle slow arc",
    };
  }
  if (/吃|饿|hungry|food/.test(msg)) {
    return {
      responseZh: `${petName} 一听到"吃"字，立刻从草丛里蹦了出来，围着你转了好几圈。`,
      responseText: `${petName} leaps out of the grass the moment they hear "food", spinning excited circles around you.`,
      actionDescription: "spinning in excited circles, tongue out, bouncing on front paws",
    };
  }
  if (/玩|play|球|ball/.test(msg)) {
    return {
      responseZh: `${petName} 叼起了一根树枝，跑到你面前，把树枝放下，眼神里全是期待。`,
      responseText: `${petName} grabs a stick and drops it right at your feet, eyes bright with anticipation.`,
      actionDescription: "trotting forward with stick in mouth, dropping it and bouncing eagerly",
    };
  }
  if (/好不好|怎么样|how are/.test(msg)) {
    return {
      responseZh: `${petName} 在阳光里打了个滚，又站起来抖了抖身子，看起来很满足。`,
      responseText: `${petName} rolls in the sunlight then shakes themselves off, looking thoroughly content.`,
      actionDescription: "rolling onto back in warm grass, legs in the air, then springing back up",
    };
  }
  if (/爱你|爱|love/.test(msg)) {
    return {
      responseZh: `${petName} 跑过来，把头轻轻靠在你的手边，尾巴摇得停不下来。`,
      responseText: `${petName} runs to you and leans their head gently against your hand, tail wagging without stop.`,
      actionDescription: "running forward then pressing head against hand, tail wagging furiously",
    };
  }

  // Generic fallback — still varied
  const generics = [
    {
      responseZh: `${petName} 抬起头望向你来的方向，尾巴慢慢摇了起来。`,
      responseText: `${petName} looks up in your direction, tail beginning a slow steady wag.`,
      actionDescription: "lifting head alertly, ears forward, tail wagging in a slow arc",
    },
    {
      responseZh: `${petName} 从草地上站起来，小跑着向你靠近，鼻子不停地嗅着空气。`,
      responseText: `${petName} rises from the grass and trots toward you, nose working the air.`,
      actionDescription: "trotting forward nose-up, sniffing the air with each step",
    },
    {
      responseZh: `${petName} 把你说的话听进了心里，在原地转了一个圈，然后望着远方。`,
      responseText: `${petName} takes in your words, turning a small circle before gazing softly into the distance.`,
      actionDescription: "turning a slow circle then sitting alert, head tilted, ears perked",
    },
  ];

  return generics[Math.floor(Math.random() * generics.length)];
}
