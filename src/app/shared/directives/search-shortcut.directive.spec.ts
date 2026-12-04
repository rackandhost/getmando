import { Component } from '@angular/core';
import { TestBed, type ComponentFixture } from '@angular/core/testing';

import { SearchModalService } from '../../core/search/search-modal.service';

import { SearchShortcutDirective } from './search-shortcut.directive';

@Component({
  imports: [SearchShortcutDirective],
  template: `<div appSearchShortcut>
    <input id="field" type="text" />
    <textarea id="notes"></textarea>
    <select id="choice">
      <option>one</option>
    </select>
    <div id="rich" contenteditable="true"><span id="rich-child">text</span></div>
    <div id="not-editable" contenteditable="false">static</div>
    <button id="button" type="button">button</button>
  </div>`,
})
class HostComponent {}

describe('SearchShortcutDirective', () => {
  let fixture: ComponentFixture<HostComponent>;
  let modal: SearchModalService;

  const press = (
    init: KeyboardEventInit = {},
    target: EventTarget = document.body,
  ): KeyboardEvent => {
    const event = new KeyboardEvent('keydown', {
      key: '/',
      bubbles: true,
      cancelable: true,
      ...init,
    });
    target.dispatchEvent(event);
    return event;
  };

  const byId = (id: string) => fixture.nativeElement.querySelector(`#${id}`) as HTMLElement;

  beforeEach(() => {
    fixture = TestBed.createComponent(HostComponent);
    fixture.detectChanges();
    modal = TestBed.inject(SearchModalService);
  });

  afterEach(() => {
    document.querySelectorAll('dialog').forEach((dialog) => dialog.remove());
  });

  it('opens the modal on "/" and prevents the browser default', () => {
    const event = press();

    expect(modal.isOpen()).toBe(true);
    expect(event.defaultPrevented).toBe(true);
  });

  it('opens when "/" is typed from a non-editable control', () => {
    press({}, byId('button'));
    expect(modal.isOpen()).toBe(true);
  });

  it('opens with Shift held, as on layouts where "/" needs Shift', () => {
    press({ key: '/', code: 'Digit7', shiftKey: true });

    expect(modal.isOpen()).toBe(true);
  });

  it('ignores other keys', () => {
    const event = press({ key: '?' });

    expect(modal.isOpen()).toBe(false);
    expect(event.defaultPrevented).toBe(false);
  });

  it.each([
    ['Ctrl', { ctrlKey: true }],
    ['Meta', { metaKey: true }],
    ['Alt', { altKey: true }],
  ])('leaves %s+"/" to the browser and the OS', (_name, modifier) => {
    const event = press(modifier);

    expect(modal.isOpen()).toBe(false);
    expect(event.defaultPrevented).toBe(false);
  });

  it('ignores "/" while an IME composition is in progress', () => {
    const event = press({ isComposing: true });

    expect(modal.isOpen()).toBe(false);
    expect(event.defaultPrevented).toBe(false);
  });

  it.each([['field'], ['notes'], ['choice'], ['rich'], ['rich-child']])(
    'ignores "/" typed in the editable target #%s',
    (id) => {
      const event = press({}, byId(id));

      expect(modal.isOpen()).toBe(false);
      expect(event.defaultPrevented).toBe(false);
    },
  );

  it('does not treat contenteditable="false" as editable', () => {
    press({}, byId('not-editable'));

    expect(modal.isOpen()).toBe(true);
  });

  it('ignores "/" while any dialog is open, such as the theme picker', () => {
    const dialog = document.createElement('dialog');
    dialog.setAttribute('open', '');
    document.body.appendChild(dialog);

    const event = press();

    expect(modal.isOpen()).toBe(false);
    expect(event.defaultPrevented).toBe(false);
  });

  it('opens again once the dialog has closed', () => {
    const dialog = document.createElement('dialog');
    document.body.appendChild(dialog);

    press();

    expect(modal.isOpen()).toBe(true);
  });

  it('stops listening when the view is destroyed, as on /configure', () => {
    fixture.destroy();

    const event = press();

    expect(modal.isOpen()).toBe(false);
    expect(event.defaultPrevented).toBe(false);
  });
});
