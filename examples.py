"""Original fictional *source histories* only. All continuations use the local model."""

import time

SOURCES = {
    "Cleo": """
<is this the cleo who drew a cat on my receipt
>depends. did you keep it
<it's on my fridge
>ok then yes
|
<how was pottery
>my bowl has a lean
<leaning is a style
>thank you that's what i told the teacher
|
>toast knocked my tea over again
<toast is the cat right
>toast is the criminal
|
<what are you eating
>cereal. it's 9pm don't judge
<what kind though
>the boring one. i'm in my boring era
|
>ok wait have you heard the new record
<not yet is it good
>track four. headphones. go
<oh wow ok
>told youuu
|
<you around thursday?
>thursday is pottery
>friday?
<friday works
>ok friday
|
<sorry running ten late
>all good i'm also late
<perfect system
|
>that soup place was so good
<the bread though
>i'm still thinking about the bread
|
<how's toast
>asleep in the sink
<as one does
>he looks so proud
|
<did you finish the mug
>it exploded in the kiln
<no
>rip mug. gone too soon
|
>do you own an umbrella
<define own
>ok so no
<i have a hood
|
<what are you up to
>pretending to clean
<how's that going
>i moved one cup
|
<movie this week?
>yes but nothing sad
<so nothing i've suggested ever
>exactly
|
>my train just stopped
<like at a station
>like in a field
<say hi to the cows
>there is one cow. we've made eye contact
|
<how was pottery
>made a plate!! it's flat!!
<flat is the whole job
>i know i'm basically done
|
<can't do saturday anymore sorry
>no worries
>sunday?
<sunday's good
>ok sunday
|
>what's that song you played in the car
<the one you said was bad
>i was wrong. send it
|
<toast update?
>he opened a cupboard
<how
>i don't want to know
|
<you up?
>unfortunately
<why unfortunately
>neighbour has discovered the drums
|
>are you good at assembling furniture
<confidently bad
>great come over i have a shelf
<when
>saturday? bring snacks
|
<shelf still standing?
>mostly
<mostly
>we don't put things on the left side
|
<ok best sandwich in the city go
>the one from the corner shop after midnight
<that's a feeling not a sandwich
>and yet
|
>i got a parking ticket on a bike
<that's not possible
>i'm very talented
|
<how was your mum's
>loud. nice. so much food
<leftovers?
>i have a whole drawer
|
<coffee tomorrow?
>can't tomorrow i'm opening the shop
>after 4?
<after 4 is good
>ok see you there
|
>do i cut my hair
<how much hair
>like a concerning amount
<do it
>ok no now i'm scared
|
<did you cut it
>two inches
<wild
>i'm basically a new person
|
<how was pottery
>teacher said my vase had personality
<that's bad right
>it's so bad
|
>toast ate a flower
<is he ok
>he's fine. the flower isn't
|
<what are you listening to
>rain sounds
<it's raining outside
>these are better rain sounds
|
<dinner friday?
>i'm wiped this week
>next week?
<yeah no stress
>thank youuu
|
>ok i'm alive again
<welcome back
>what did i miss
<i bought an umbrella
>who ARE you
|
<noodles or tacos
>don't make me choose
<choose
>noodles. no. yes noodles
|
<how's the shelf
>we lost the left side
<told you
>he's in a better place
|
>wait is it your birthday this month
<it was last week
>WHAT
>why didn't you say
<i'm saying now
|
<thanks for the mug
>does it hold liquid
<for about a minute
>that's a record for me
|
>someone at the shop asked if i'm famous
<what did you say
>i said not yet
|
<how was pottery
>skipped it. nap won
<respect
>best class i've had
|
<toast update?
>he's wearing a cone
<oh no
>he walks like a lamp
|
<you around sunday?
>sunday's good
>morning or after
<after. always after
>correct answer
|
>that walk was so nice
<we were lost for an hour
>lost but nice
|
<what are you eating
>toast. the food. not the cat
<had to check
>he was worried too
|
<how was pottery
>made something good actually??
<show me
>no you'll make fun of it
<probably yeah
|
<are you still up
>sadly
<drums?
>drums
|
<can't make thursday sorry
>boo
>friday?
<friday yes
>ok friday
|
>do you ever just want to move to a lighthouse
<who's making coffee in the lighthouse
>you obviously
|
<how's toast
>cone is off. he's insufferable
<good for him
|
>finally finished the bowl
<the leaning one?
>new one. it leans the other way
<you should teach me how to make one sometime
>haha maybe
""",
    "Maya": """
>ok the photos came out
>you'll never guess which one i'm framing
<please not the one with the pigeon
>me and that pigeon have a bond now
<it stole your croissant maya
>exactly. we have history
|
<how was your first day at the studio?
>surprisingly good??
>except i made coffee and forgot to put a mug under it
<ah the house special
<one flat white for the floor
>😭
|
>hey are we still doing sunday
<yeah i'm free after 2
<wanna try the market by the station?
>yes yes just one thing
>no more vintage cameras for me
<no promises
|
<developed that last roll from sunday
>wait show me
>did the one in the rain turn out?
<barely but i kinda love it
>ok send it when you're home
|
>i've been staring at the rain photo for like ten minutes
<worth getting soaked for then?
>absolutely
>so when are we taking the next one?
""",
    "Tess": """
<you in the queue?
>behind the guy with the giant purple hat
>impossible to miss lol
<found him
<oh there's two of them
>of course there are 💀
|
>that opener was ridiculous
<the bass is still rattling around my head
>already looking for tickets to the next one
<send em my way
|
<made you a playlist for the train
>no way you put that song first
>i'm giggling on public transport
<my work here is done
|
>quiet night tonight or are we going outside
<quiet one i think
>good call. i'm in bed already lol
|
<just saw the lineup for friday
>oh???
>tell me it's who i think it is
""",
    "Nina": """
>I'm heading to the library. Need anything?
<maybe a reason to finish this essay
>Can't help there. Banana bread?
<that'll do nicely
|
<how's your presentation looking?
>Done. I'm closing the laptop and walking to the lake.
<good idea actually
>You're welcome to join.
|
>Thanks for listening yesterday.
<i'm glad you told me
>It helped to say it out loud.
|
<feel like we've both been flat out lately
>Yeah. I miss our walks.
<me too
|
>I've got a completely free Saturday for once.
>Want to do something together?
""",
}

_PORTRAITS = {"Maya": "maya.jpg", "Tess": "tess.jpg", "Nina": "nina.jpg"}


def examples():
    now_ms = int(time.time() * 1000)
    for n, (name, source) in enumerate(SOURCES.items()):
        lines = source.strip().splitlines()
        days = 2 if name == "Cleo" else 4
        breaks = sum(1 for line in lines if line == "|")
        msg_count = sum(1 for line in lines if line != "|")
        # Ensure the last message is never in the future and Cleo sorts newest.
        ts = now_ms - (days * breaks + n) * 86400000 - msg_count * 42000
        messages = []
        for line in lines:
            if line == "|":
                ts += days * 86400000
                continue
            ts += 42000
            messages.append(
                dict(
                    id=f"{name}-{len(messages)}",
                    speaker="self" if line[0] == "<" else "partner",
                    timestamp=ts,
                    text=line[1:],
                )
            )
        item = dict(
            id=name.lower(),
            name=name,
            fictional=True,
            source="fictional",
            dated=True,
            me="",
            messages=messages,
            trainingConsent=False,
            corrections={},
            revision=1,
        )
        if name in _PORTRAITS:
            item["portrait"] = _PORTRAITS[name]
        yield item
