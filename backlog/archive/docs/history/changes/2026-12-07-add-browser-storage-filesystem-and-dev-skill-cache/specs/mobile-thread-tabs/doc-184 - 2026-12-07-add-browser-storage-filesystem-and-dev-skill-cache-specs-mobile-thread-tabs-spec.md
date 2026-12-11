---
id: doc-184
title: >-
  2026-12-07-add-browser-storage-filesystem-and-dev-skill-cache -
  specs/mobile-thread-tabs/spec
type: specification
created_date: '2026-12-11T22:45:17Z'
updated_date: '2026-12-11T22:58:51Z'
---
> Imported supporting material for [TASK-14](../../../../../../tasks/task-14%20-%202026-12-07-add-browser-storage-filesystem-and-dev-skill-cache.md). The task owns current progress and acceptance. Apply the repository's current Backlog.md workflow when executing this material. Original dates, evidence, and historical outcomes follow.

# Spec Delta

## Purpose

Defines touch-friendly conversation tabs that preserve the existing action owner while removing cramped permanent action buttons on mobile.

## ADDED Requirements

### Requirement: Mobile conversation tabs use touch-sized targets

Conversation tabs SHALL provide a larger stable selection target on narrow or coarse-pointer layouts without reducing desktop information density.

#### Scenario: Conversation tabs render on mobile

- **WHEN** the chat uses top conversation tabs on a narrow or coarse-pointer device
- **THEN** each tab provides a touch-sized height and a wider readable title area

#### Scenario: Desktop tabs render

- **WHEN** the same tabs render on a fine-pointer desktop layout
- **THEN** they retain the existing compact dimensions and visible close and overflow controls

### Requirement: Mobile tab actions open from long press

The whole mobile conversation tab SHALL open the existing thread-tab action menu from a long press while a normal tap continues to select the conversation.

#### Scenario: User long presses a mobile tab

- **GIVEN** the tab can be closed, deleted, or used to close neighboring tabs
- **WHEN** the user long presses the tab
- **THEN** the existing context menu exposes every applicable action, including closing that tab, without showing permanent dots or close buttons

#### Scenario: User taps a mobile tab

- **WHEN** the user taps without holding or dragging
- **THEN** the conversation becomes active and no action menu is required

#### Scenario: User scrolls the tab strip

- **WHEN** the user drags horizontally through overflowing tabs
- **THEN** the strip scrolls without treating the drag as a tab action

### Requirement: Alternative input access remains available

Mobile presentation changes SHALL NOT remove keyboard, desktop pointer, or context-menu access to thread-tab actions.

#### Scenario: Keyboard or desktop user operates tabs

- **WHEN** a user navigates with a keyboard or fine pointer
- **THEN** selection, close, overflow, context-menu, focus, and scrolling behavior remain available
