import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import fs from "fs";
import path from "path";

const SETTINGS_FILE_PATH = path.join(process.cwd(), "..", "neeram-source", "wacrm_settings.json");

function readLocalSettingsFile(): boolean | null {
  try {
    if (fs.existsSync(SETTINGS_FILE_PATH)) {
      const content = fs.readFileSync(SETTINGS_FILE_PATH, "utf8");
      const parsed = JSON.parse(content);
      if (typeof parsed.allowPublicSignup === "boolean") {
        return parsed.allowPublicSignup;
      }
    }
  } catch (e) {
    // Ignored
  }
  return null;
}

export async function GET() {
  // 1. Try querying neeram-source backend service
  try {
    const neeramUrl = process.env.NEERAM_SOURCE_API_URL || "http://localhost:5000/api/v1";
    const res = await fetch(`${neeramUrl}/admin/wacrm/settings/signup/public`, {
      cache: "no-store",
    });

    if (res.ok) {
      const json = await res.json();
      if (json?.data?.allowPublicSignup !== undefined) {
        return NextResponse.json({ allowPublicSignup: json.data.allowPublicSignup !== false });
      }
    }
  } catch (e) {
    // Fallthrough to local file check
  }

  // 2. Check local persistent setting file
  const localSetting = readLocalSettingsFile();
  if (localSetting !== null) {
    return NextResponse.json({ allowPublicSignup: localSetting });
  }

  // 3. Query Supabase database
  try {
    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!;
    const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!;
    const supabase = createClient(supabaseUrl, supabaseAnonKey);

    const { data, error } = await supabase
      .from("system_settings")
      .select("value")
      .eq("key", "allow_public_signup")
      .maybeSingle();

    if (!error && data?.value) {
      const val = data.value;
      let allowPublicSignup = true;
      if (typeof val === "object" && val !== null) {
        allowPublicSignup = val.allow_public_signup !== false && val.allow_public_signup !== "false";
      } else if (typeof val === "boolean") {
        allowPublicSignup = val;
      } else if (typeof val === "string") {
        allowPublicSignup = val.toLowerCase() !== "false";
      }
      return NextResponse.json({ allowPublicSignup });
    }
  } catch (err) {
    // Ignored
  }

  return NextResponse.json({ allowPublicSignup: true });
}
