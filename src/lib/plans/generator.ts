import type {
  CreatePlanInput,
  DesktopKind,
  DesktopPlan,
  DesktopPlatform,
  PlanCase,
} from "./types";

export function generateDesktopPlan(input: CreatePlanInput): DesktopPlan {
  const appName = input.appName.trim() || "the app";
  const cases = [
    ...lifecycle(appName, input.platform),
    ...windowing(appName, input.platform),
    ...inputAndA11y(appName),
    ...filesAndData(appName, input.features),
    ...kindCases(appName, input.kind, input.features),
    ...platformCases(appName, input.platform),
    ...resilience(appName, input.platform),
  ];

  return {
    id: crypto.randomUUID(),
    createdAt: new Date().toISOString(),
    appName,
    platform: input.platform,
    kind: input.kind,
    features: input.features.trim(),
    summary: writePlanSummary(appName, input.platform, input.kind, cases.length),
    cases,
  };
}

function writePlanSummary(
  appName: string,
  platform: DesktopPlatform,
  kind: DesktopKind,
  count: number,
) {
  return `Probe drafted ${count} desktop QA cases for ${appName} on ${labelPlatform(platform)}. Native desktop apps cannot be driven from a URL the way a web app can, so this is the working substitute: a release playbook a solo developer can run in under an hour. Start with install, open, save, and crash recovery. Then cover the ${kind} flows you listed. Re-run the list after every installer change.`;
}

function lifecycle(appName: string, platform: DesktopPlatform): PlanCase[] {
  return [
    {
      id: "install",
      area: "Install",
      title: "Clean install on a machine that never had the app",
      steps: [
        `Install ${appName} with the current ${labelPlatform(platform)} package`,
        "Do not migrate old settings",
        "Launch from the installed location, not the build folder",
      ],
      expected:
        "Installer completes without admin surprises. First launch shows a first-run state, not a crash or a blank window.",
      why: "Most solo-shipped desktop bugs hide in the installer, not in the happy path you run from your IDE.",
    },
    {
      id: "relaunch",
      area: "Install",
      title: "Quit and relaunch restores a usable window",
      steps: [
        `Open ${appName} and change one piece of visible state`,
        "Quit from the app menu, not by killing the process",
        "Relaunch",
      ],
      expected: "A single window appears. No duplicate processes. Last session is restored or clearly discarded.",
      why: "Users judge desktop quality on open/close, not on features.",
    },
    {
      id: "uninstall",
      area: "Install",
      title: "Uninstall leaves a clean machine",
      steps: [
        `Uninstall ${appName} with the OS installer`,
        "Look for leftover services, login items, and Start/Dock entries",
      ],
      expected: "The app is gone from launchers. User documents are kept unless the user asked to delete them.",
      why: "Leftover helpers are the fastest way to earn one-star reviews.",
    },
  ];
}

function windowing(appName: string, platform: DesktopPlatform): PlanCase[] {
  return [
    {
      id: "resize",
      area: "Window",
      title: "Window resize does not clip primary actions",
      steps: [
        `Open ${appName}`,
        "Resize to the smallest allowed size",
        "Maximize, then restore",
      ],
      expected: "No overlapping labels, no unreachable buttons, no persistent scrollbar on an empty view.",
      why: "Desktop users live at odd window sizes. Web layout habits leak here.",
    },
    {
      id: "display",
      area: "Window",
      title: "Multi-display move keeps the window on-screen",
      steps: [
        `Open ${appName} on the primary display`,
        "Drag it to a second display with a different scale",
        "Disconnect the second display if you can",
      ],
      expected: `The window relocates onto the remaining display. ${appName} does not open off-screen next time.`,
      why: "Off-screen windows look like a dead app.",
    },
    {
      id: "dpi",
      area: "Window",
      title: `${labelPlatform(platform)} scaling does not blur chrome`,
      steps: [
        "Set OS scale to 125% or 200%",
        `Launch ${appName}`,
        "Inspect icons, hairlines, and text",
      ],
      expected: "Chrome is sharp. Hit targets remain clickable. No tiny unreadable labels.",
      why: "HiDPI is not optional on modern laptops.",
    },
  ];
}

function inputAndA11y(appName: string): PlanCase[] {
  return [
    {
      id: "keyboard",
      area: "Input",
      title: "Every primary action has a keyboard path",
      steps: [
        `Open ${appName}`,
        "Put the keyboard away from the mouse",
        "Create, save, and close using only the keyboard",
      ],
      expected: "Tab order is sensible. Enter/Escape behave as the OS suggests. No focus trap.",
      why: "Power users and accessibility users are the same test here.",
    },
    {
      id: "shortcuts",
      area: "Input",
      title: "Standard shortcuts are not stolen",
      steps: [
        "Press Cmd/Ctrl+C, V, Z, W, Q, and comma",
        "Confirm each matches platform convention or is documented",
      ],
      expected: "Copy/paste/undo work in text fields. Close-window and quit are distinct.",
      why: "Fighting the OS is a defect even if your feature works.",
    },
    {
      id: "a11y-name",
      area: "Accessibility",
      title: "Icon-only toolbar buttons expose names",
      steps: [
        "Turn on the OS screen reader or Accessibility Inspector",
        "Select each toolbar icon",
      ],
      expected: "Every control has a name. No unlabeled 'button'.",
      why: "This is the desktop equivalent of missing alt text.",
    },
  ];
}

function filesAndData(appName: string, features: string): PlanCase[] {
  const mentionsFiles = /file|save|export|import|document|project/i.test(features);
  return [
    {
      id: "save",
      area: "Data",
      title: mentionsFiles
        ? "Save, quit, reopen restores the document"
        : "User data survives a quit",
      steps: [
        `Change something meaningful in ${appName}`,
        "Quit",
        "Relaunch and look for that change",
      ],
      expected: "Data is present or the user was asked to save. No silent discard.",
      why: "Data loss is the one bug users do not forgive.",
    },
    {
      id: "file-dialog",
      area: "Data",
      title: "Open/Save uses the native file dialog",
      steps: [
        "Trigger Open and Save",
        "Cancel the dialog",
        "Choose a path with spaces and a non-ASCII character",
      ],
      expected: "Cancel is a no-op. Unusual paths work. The app does not hang if the dialog is dismissed.",
      why: "Custom file pickers fail in ways native dialogs do not.",
    },
    {
      id: "corrupt",
      area: "Data",
      title: "A corrupt document does not take down the process",
      steps: [
        "Create a valid file, then truncate or edit it in a text editor",
        `Open it with ${appName}`,
      ],
      expected: "An error is shown. The app stays up. Last good file still opens.",
      why: "Crash-on-open is a support nightmare.",
    },
  ];
}

function kindCases(
  appName: string,
  kind: DesktopKind,
  features: string,
): PlanCase[] {
  const extra: PlanCase[] = [];
  if (kind === "developer") {
    extra.push({
      id: "cli-gui",
      area: "Product",
      title: "GUI and any CLI stay in agreement",
      steps: [
        `Perform one action in the ${appName} UI`,
        "Inspect the on-disk project or config it wrote",
        "If a CLI exists, run the equivalent command",
      ],
      expected: "The same artifact is produced. Paths and exit codes are documented.",
      why: "Developer tools are used in scripts. UI-only truth will drift.",
    });
  }
  if (kind === "media") {
    extra.push({
      id: "playback",
      area: "Product",
      title: "Playback survives window blur and sleep",
      steps: [
        "Start playback",
        "Switch to another app, then back",
        "Sleep the machine for a minute if you can, then wake",
      ],
      expected: "State is coherent: playing, paused, or a clear resume prompt. No silent audio.",
      why: "Media bugs show up at the OS boundary, not in the timeline.",
    });
  }
  if (kind === "productivity") {
    extra.push({
      id: "offline",
      area: "Product",
      title: "Core editing works offline",
      steps: [
        "Disconnect the network",
        `Create and edit a document in ${appName}`,
        "Reconnect and confirm sync or a clear pending state",
      ],
      expected: "Editing never blocks on the network. Conflicts are visible, not silent.",
      why: "Productivity apps that freeze offline feel broken even when the cloud is fine.",
    });
  }
  if (kind === "utility") {
    extra.push({
      id: "tray",
      area: "Product",
      title: "Background/tray behavior is honest",
      steps: [
        "Close the main window",
        "Confirm whether the process is still running",
        "Use the tray/menu extra to reopen and to quit",
      ],
      expected: "Close vs quit is obvious. No orphan process after Quit.",
      why: "Utilities that will not die become malware in the user's mind.",
    });
  }
  if (features.trim()) {
    extra.push({
      id: "named-features",
      area: "Product",
      title: "Named feature paths get a dedicated pass",
      steps: [
        `Read the feature list: ${features.trim()}`,
        "For each named feature, run the happy path once",
        "Then interrupt it: cancel, empty input, disconnected network",
      ],
      expected: "Each feature either completes or fails with a specific, recoverable error.",
      why: "Generic smoke tests will not touch the thing you actually shipped.",
    });
  }
  return extra;
}

function platformCases(appName: string, platform: DesktopPlatform): PlanCase[] {
  if (platform === "macos") {
    return [
      {
        id: "notarize",
        area: "Platform",
        title: "Gatekeeper allows a clean first launch",
        steps: [
          "Copy the build to a second Mac if you can",
          `Open ${appName} from Finder, not Terminal`,
        ],
        expected: "No unidentified-developer loop after you signed/notarized. Sparkle/updates still work.",
        why: "Unsigned builds lie to you on your own machine.",
      },
    ];
  }
  if (platform === "windows") {
    return [
      {
        id: "smartscreen",
        area: "Platform",
        title: "SmartScreen and installer elevation are expected",
        steps: [
          `Run the ${appName} installer on a non-dev Windows box`,
          "Note whether elevation is requested",
          "Install per-user if you claim per-user",
        ],
        expected: "No surprise UAC. Auto-start and protocol handlers match the installer copy.",
        why: "Windows trust UI is part of the product.",
      },
    ];
  }
  if (platform === "electron" || platform === "tauri") {
    return [
      {
        id: "shell",
        area: "Platform",
        title: "Renderer cannot reach unexpected OS capabilities",
        steps: [
          "Open any webview DevTools in a production build (should be off)",
          "Trigger open-external, file write, and notification permission",
        ],
        expected:
          "DevTools disabled in prod. file:// and node integration cannot be abused from untrusted content.",
        why: "A desktop shell around a web UI inherits both sets of bugs.",
      },
    ];
  }
  return [
    {
      id: "package",
      area: "Platform",
      title: "Distro package installs and removes cleanly",
      steps: [
        `Install ${appName} from the artifact you will actually publish`,
        "Launch, then remove the package",
      ],
      expected: "Desktop entry works. Uninstall removes the entry.",
      why: "Tarballs that only run from the build tree are not a release.",
    },
  ];
}

function resilience(appName: string, platform: DesktopPlatform): PlanCase[] {
  return [
    {
      id: "kill",
      area: "Resilience",
      title: "Forced kill does not corrupt the last document",
      steps: [
        `Open a document in ${appName} and type a known sentence`,
        `Force quit the process (${platform === "windows" ? "Task Manager" : "kill -9"})`,
        "Relaunch",
      ],
      expected: "File is intact, recovered, or the user is told recovery failed. No half-written JSON.",
      why: "OS updates and laptop lids will do this to you.",
    },
    {
      id: "permissions",
      area: "Resilience",
      title: "Denied OS permission degrades, it does not hang",
      steps: [
        "Deny camera, mic, notifications, or documents folder as relevant",
        `Use the ${appName} feature that needs it`,
      ],
      expected: "A specific explanation and a button to open system settings. No spinner forever.",
      why: "Permission dialogs are where desktop apps look unfinished.",
    },
  ];
}

function labelPlatform(platform: DesktopPlatform) {
  switch (platform) {
    case "macos":
      return "macOS";
    case "windows":
      return "Windows";
    case "linux":
      return "Linux";
    case "electron":
      return "Electron";
    case "tauri":
      return "Tauri";
  }
}
