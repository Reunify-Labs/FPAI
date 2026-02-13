/* ═══════════════════════════════════════════════════════════
 *  Fake "How does Clawdbot work?" session
 *
 *  This hard-coded session demonstrates the full block tree:
 *
 *  depth 0 (column 0):
 *    ├─ main-block     "How Clawdbot Works – High-Level Overview"
 *    └─ thread-next    "Programming Clawdbot's Pick-and-Place Routine"
 *
 *  depth 1 (column 1):
 *    ├─ sub-claw       "Claw Mechanism – From Motor to Grip"
 *    └─ sub-drive      "Drive System – Motors, Gears, and Wheels"
 *
 *  depth 2 (column 2):
 *    └─ sub-torque     "Torque and Gear Ratios in the Claw"
 *
 *  See: .ai_context/fp-ai-block-interface.md § "Example Demo Scenario"
 * ═══════════════════════════════════════════════════════════ */

import type { Session } from "@/types/block"

export const CLAWDBOT_SESSION: Session = {
  id: "session-clawdbot",
  question: "How does Clawdbot work?",
  createdAt: "2026-02-08T10:00:00Z",
  activeBlockId: "main-block",

  blocks: [
    /* ───────── depth 0 — Main Block ───────── */
    {
      id: "main-block",
      title: "How Clawdbot Works – High-Level Overview",
      depth: 0,
      parentId: null,
      threadId: "thread-main",
      status: "confirmed",
      originQuestion: "How does Clawdbot work?",
      thinking: "The user wants to understand how a Clawdbot robot works. I'll break this into first-principles: mechanical (claw + drive), computational (brain), and electrical (power). The user seems to have a general STEM background based on the question phrasing. I'll provide a high-level overview with 4 key subsystems, each explained from fundamental components upward.",
      model: "Polaris Union",
      summary:
        "A structured breakdown of the Clawdbot robot: mechanical claw, drive system, brain, and power.",
      content: `## Overview

Clawdbot is a small, programmable robot built around four core systems that work together to pick up, carry, and place objects autonomously.

### 1. The Mechanical Claw
The claw is the robot's end-effector — a set of opposing fingers driven by a single motor through a four-bar linkage. When the motor rotates, the linkage converts rotation into a symmetric open/close motion, allowing the claw to grip objects of varying size.

### 2. The Drive System
Two DC motors power the left and right wheels independently (differential drive). By varying the speed of each wheel, the robot can move forward, reverse, or turn in place. A simple gear train multiplies torque from each motor to handle heavier loads on rough surfaces.

### 3. The Brain
An embedded microcontroller (e.g., VEX Cortex or Arduino-class board) runs a continuous sense → think → act loop:
- **Sense**: read bumper switches, ultrasonic rangefinders, and encoder ticks.
- **Think**: decide next action based on sensor data and the current task state.
- **Act**: send PWM signals to motor controllers.

### 4. Power and Safety
A rechargeable battery pack powers all electronics and motors. Voltage regulators keep logic and motor rails separate to prevent brownouts. Hardware limit switches prevent the claw from over-closing.`,
      media: [
        {
          id: "media-1",
          type: "image",
          source: "/assets/placeholder-clawdbot.png",
          label: "Clawdbot robot — front view",
        },
        {
          id: "media-2",
          type: "diagram",
          source: "/assets/placeholder-diagram.png",
          label: "Main component diagram",
        },
        {
          id: "media-3",
          type: "video",
          source: "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
          label: "Clawbot in action — competition footage",
        },
      ],
      messages: [],
    },

    /* ───────── depth 0, same thread — Thread continuation ───────── */
    {
      id: "thread-next",
      title: "Programming Clawdbot's Pick-and-Place Routine",
      depth: 0,
      parentId: null,
      threadId: "thread-main",
      status: "learning",
      originQuestion: "Now I understand the hardware. How does the robot actually pick and place objects?",
      thinking: "The user has confirmed the main block about hardware and wants to move to the programming side. This is a natural thread continuation — same depth, building on the hardware knowledge. I'll structure this around the pick-and-place routine as a finite state machine with 3 phases.",
      model: "Polaris Union",
      summary:
        "How the control loop orchestrates sensors and actuators to autonomously pick and place objects.",
      content: `## Pick-and-Place Routine

Once the hardware is understood, the next step is programming the robot's behaviour. A typical pick-and-place routine consists of three phases:

### Phase 1 — Search
The robot drives forward while sweeping an ultrasonic sensor. When it detects an object within grasp range (< 15 cm), it stops and aligns.

### Phase 2 — Approach & Grasp
The robot creeps forward at low speed. A front bumper switch confirms contact. The claw motor is then driven to the "closed" position. An encoder on the claw motor verifies the grip by checking that the motor stalled (current spike) within the expected tick range.

### Phase 3 — Transport & Place
The robot reverses, rotates toward the drop zone using dead-reckoning (encoder ticks per wheel), drives to the target, and opens the claw.

Each phase is a state in a finite state machine, making the code modular and easy to debug.`,
      media: [
        {
          id: "media-4",
          type: "diagram",
          source: "/assets/placeholder-fsm.png",
          label: "Finite state machine diagram for pick-and-place",
        },
      ],
      messages: [],
    },

    /* ───────── depth 1 — Sub Block: Claw ───────── */
    {
      id: "sub-claw",
      title: "Claw Mechanism – From Motor to Grip",
      depth: 1,
      parentId: "main-block",
      threadId: "thread-claw",
      status: "confirmed",
      originQuestion: "How does the mechanical claw work?",
      highlightContext: "a set of opposing fingers driven by a single motor through a four-bar linkage",
      sourceBlockId: "main-block",
      thinking: "The user highlighted the four-bar linkage description in the main block. They want to understand the claw mechanism in detail. I'll break down: linkage geometry, key parameters (grip range, force, speed), and the friction/slip considerations.",
      model: "Polaris Union",
      summary:
        "How rotational motor motion becomes the opening and closing of the claw fingers.",
      content: `## From Rotation to Grip

The claw uses a **four-bar linkage** to convert the motor's continuous rotation into a parallel open/close movement of two opposing fingers.

### How It Works
1. The motor shaft drives a small **crank arm**.
2. The crank arm connects to two symmetric **coupler links**.
3. Each coupler link pivots a **finger** about a fixed point on the chassis.
4. Because the geometry is mirrored, both fingers open and close symmetrically.

### Key Parameters
- **Grip range**: 30 mm – 120 mm (adjustable by changing coupler link length).
- **Grip force**: proportional to motor torque × mechanical advantage of the linkage.
- **Speed**: full open-to-close in ~0.4 seconds at max RPM.

### Friction and Slip
Rubber pads on the finger tips increase friction coefficient from ~0.3 (bare metal) to ~0.8, significantly improving grip reliability on smooth objects like cubes and cylinders.`,
      media: [
        {
          id: "media-5",
          type: "diagram",
          source: "/assets/placeholder-linkage.png",
          label: "Four-bar linkage claw diagram",
        },
      ],
      messages: [],
    },

    /* ───────── depth 1 — Sub Block: Drive System ───────── */
    {
      id: "sub-drive",
      title: "Drive System – Motors, Gears, and Wheels",
      depth: 1,
      parentId: "main-block",
      threadId: "thread-drive",
      status: "learning",
      originQuestion: "How does the drive system work?",
      highlightContext: "Two DC motors power the left and right wheels independently (differential drive)",
      sourceBlockId: "main-block",
      summary:
        "Differential drive: two independently controlled motors for locomotion and turning.",
      content: `## Differential Drive

Clawdbot uses **differential drive** — two wheels, each powered by its own DC motor. This is the simplest configuration that allows both straight-line travel and in-place rotation.

### Gear Train
Each motor connects to its wheel through a **2-stage spur gear reduction** (ratio 1:5). This multiplies the motor's torque by 5× at the cost of reducing wheel speed by the same factor. The result is enough torque to climb small ramps and push obstacles.

### Steering
| Left Motor | Right Motor | Result          |
|-----------|-------------|-----------------|
| Forward   | Forward     | Drive straight  |
| Reverse   | Reverse     | Drive backward  |
| Forward   | Reverse     | Spin clockwise  |
| Reverse   | Forward     | Spin counter-CW |
| Forward   | Stop        | Arc right       |

### Encoders
Optical quadrature encoders on each motor shaft provide ~360 ticks/revolution, enabling:
- **Odometry**: estimating distance traveled.
- **PID speed control**: maintaining consistent speed on varying surfaces.`,
      media: [
        {
          id: "media-6",
          type: "animation",
          source: "/assets/placeholder-drive-anim.mp4",
          label: "Differential drive simulation",
        },
      ],
      messages: [],
    },

    /* ───────── depth 2 — Sub-Sub Block: Torque ───────── */
    {
      id: "sub-torque",
      title: "Torque and Gear Ratios in the Claw",
      depth: 2,
      parentId: "sub-claw",
      threadId: "thread-torque",
      status: "draft",
      isEditable: true,
      originQuestion: "How do gear ratios affect grip strength?",
      highlightContext: "proportional to motor torque × mechanical advantage of the linkage",
      sourceBlockId: "sub-claw",
      thinking: "The user highlighted the torque × mechanical advantage statement. This is a quantitative question — I'll use first-principles physics: torque, gear ratios, moment arms, and force calculations with concrete numbers to show the trade-off between speed and grip force.",
      model: "Polaris Union",
      summary:
        "Why gear ratios matter: trading speed for grip strength in the claw mechanism.",
      content: `## Torque × Gear Ratio = Grip Strength

The claw motor produces a base torque of about **0.15 N·m**. A 3:1 gear reduction at the claw joint amplifies this to **0.45 N·m** at the finger pivot.

### Why This Matters
- A heavier object requires more grip force to prevent slipping.
- Grip force = torque / moment arm (distance from pivot to contact point).
- With a 40 mm moment arm: grip force ≈ 0.45 / 0.04 = **11.25 N** — enough to hold a 1 kg object against gravity with margin.

### Trade-offs
| Gear Ratio | Grip Force | Close Speed | Best For            |
|-----------|------------|-------------|---------------------|
| 1:1       | 3.75 N     | Fast        | Lightweight objects |
| 3:1       | 11.25 N    | Medium      | General use         |
| 5:1       | 18.75 N    | Slow        | Heavy objects       |

### Real-World Consideration
Competition robots often use a **3:1 ratio** as a balanced default, with the option to swap gears for specific tasks. The key insight from first principles: **torque and speed are inversely related through the gear ratio**, so choose based on your application's force requirements.`,
      media: [],
      messages: [],
    },
  ],
}
