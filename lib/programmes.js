// Add more programmes by adding objects to this list. Each programme needs an id (no spaces),
// a title, a short blurb and a days array of { t: title, l: lesson, k: task }.
const D = (t, l, k) => ({ t, l, k });

export const PROGRAMMES = [
  {
    id: 'consistency',
    title: 'Consistency Starter',
    blurb: '30 days to build one small habit you can keep.',
    days: [
      D('Start small', 'Consistency comes from actions small enough to repeat on your worst day.', 'Choose one habit you can finish in two minutes and do it now.'),
      D('Name your why', 'A reason written down is harder to forget than one you only feel.', 'Write one sentence on why consistency matters to you.'),
      D('Pick your time', 'A habit tied to a fixed time needs fewer decisions.', 'Choose a daily time for your habit and keep it for the next 28 days.'),
      D('Remove one obstacle', 'Friction often decides more than motivation does.', 'Remove one thing that makes your habit harder to start.'),
      D('Make it visible', 'What you can see, you remember.', 'Put a reminder where you will see it today: a note, an alarm or a card.'),
      D('Plan for bad days', 'A rule for bad days protects the streak.', 'Write the smallest version of your habit that still counts.'),
      D('Review week one', 'A short review shows what to adjust.', 'Write what worked and what did not this week.'),
      D('Anchor to a routine', 'New habits stick better when they follow something you already do.', 'Attach your habit to an existing routine, such as after your morning meal.'),
      D('One priority', 'A day with one clear priority is easier to win.', 'Choose the one thing that makes today successful and do it first.'),
      D('Protect your first hour', 'How you start the day shapes its direction.', 'Spend your first hour without social media.'),
      D('Track honestly', 'Honest tracking is more useful than impressive tracking.', 'Record today\'s result exactly as it was, even if it was a miss.'),
      D('Handle a miss', 'A missed day is information, not failure.', 'If you missed a day, write why, then restart today with no punishment.'),
      D('Raise the bar slightly', 'Small increases are easier to sustain than big jumps.', 'Increase your habit by one small step, such as five more minutes.'),
      D('Midpoint review', 'Halfway is a good moment to look at the pattern.', 'Count the days you showed up so far and write one adjustment.'),
      D('Tell someone', 'Telling someone makes a commitment real.', 'Tell one person your goal and ask them to check on you this week.'),
      D('Guard your energy', 'Sleep and food affect how well you follow through.', 'Set tonight\'s bedtime and keep it.'),
      D('Say no once', 'Every yes uses time you cannot spend elsewhere.', 'Decline one request that does not serve your priority.'),
      D('Prepare tomorrow', 'Preparation at night removes decisions in the morning.', 'Lay out what you need for tomorrow\'s priority.'),
      D('One focused block', 'One block of focus beats scattered effort.', 'Work for 45 minutes on one task with notifications off.'),
      D('Notice progress', 'Noticing progress keeps you going.', 'Write three things you have done consistently this month.'),
      D('Learn from friction', 'Repeated friction points show what to redesign.', 'Identify the step you skip most often and make it easier.'),
      D('Help someone', 'Growth feels steadier when it includes other people.', 'Do one useful thing for someone without being asked.'),
      D('Review your goals', 'Goals need regular contact with your daily actions.', 'Open /goals and update or drop anything that no longer fits.'),
      D('Simplify', 'Fewer commitments leave more room to keep them.', 'Remove one thing from your to-do list for good.'),
      D('Rest on purpose', 'Rest planned in advance protects consistency.', 'Schedule one real rest period this week and keep it.'),
      D('Strengthen the cue', 'A clear cue starts a habit with less effort.', 'Improve your reminder or trigger so it is hard to miss.'),
      D('Revisit your why', 'Your reason may be clearer now than it was on day two.', 'Rewrite your why in one sentence and compare it with day two.'),
      D('Teach it', 'Explaining something shows what you really understand.', 'Explain to someone how you built your habit.'),
      D('Design the next month', 'Consistency continues when the next step is already decided.', 'Write what you will keep, change and add next month.'),
      D('Look back', 'Looking back shows how far a month of small steps can go.', 'Write three lines about what changed in you over these 30 days.')
    ]
  }
];

export const getProgramme = (id) => PROGRAMMES.find((p) => p.id === id) || null;
