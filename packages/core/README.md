# @kete/core

What every module stands on: a transaction that belongs to one space (`inSpace`), migrations, and
errors that carry a code instead of a message.

A module never checks who the person is. The application does, then opens the space.
