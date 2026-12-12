import * as Phaser from 'phaser';

import type { Language } from '../language';
import { addSchoolGoal } from './school';
import { CLOCK_SCENE_KEY, SCHOOL_GOAL_SCENE_KEY, TRAINING_SCENE_KEY } from './scene-keys';

export type SchoolGoalData = {
  readonly language: Language;
  readonly isOrdinary: () => boolean;
};

export class SchoolGoalScene extends Phaser.Scene {
  private onFrame: () => void = () => undefined;

  constructor() {
    super(SCHOOL_GOAL_SCENE_KEY);
  }

  create({ language, isOrdinary }: SchoolGoalData): void {
    const goal = addSchoolGoal(this, language);
    const show = (): void => {
      goal.show(this.scene.isActive(TRAINING_SCENE_KEY) && this.scene.isVisible(TRAINING_SCENE_KEY) && isOrdinary());
    };
    this.onFrame = show;
    this.scene.bringToTop();
    if (this.scene.get(CLOCK_SCENE_KEY)) this.scene.bringToTop(CLOCK_SCENE_KEY);
    this.scale.on('resize', show);
    this.events.once('shutdown', () => {
      this.onFrame = () => undefined;
      this.scale.off('resize', show);
      goal.destroy();
    });
    show();
  }

  override update(): void {
    this.onFrame();
  }
}
