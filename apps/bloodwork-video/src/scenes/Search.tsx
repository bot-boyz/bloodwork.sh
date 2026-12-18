import { C } from "../brand"
import { LABCORP, QUEST, ZIP } from "../data"
import { Agent, Chat, Field, Tool, User } from "../ui/Chat"
import { Step } from "../ui/Step"
import { Table } from "../ui/Table"

export const Search = () => (
  <Step
    number="02"
    title="Ask for a test"
    body="search_tests prices every test named, at Quest and Labcorp, in one call, with each lab’s once-per-order fees."
  >
    <Chat>
      <User at={0.8}>test my ApoB and Lp(a). I’m in {ZIP}.</User>
      <Tool at={2} name="search_tests" args={`{"tests":["apob","lp(a)"],"zip":"${ZIP}"}`}>
        <Table
          size={21}
          headers={["test", "status", "quest", "labcorp"]}
          rows={QUEST.tests.map((test, i) => ({
            key: test.code,
            cells: [
              test.name,
              <span key="s" style={{ color: C.plasma }}>
                found
              </span>,
              test.code,
              LABCORP.tests[i]?.code
            ]
          }))}
        />
        <div style={{ marginTop: 14 }}>
          <Field name="order_fees">charged once per order, however many tests</Field>
          <Field name="draws">nearest Quest center 1.8 mi, soonest open time Tue 7:30 AM</Field>
        </div>
      </Tool>
      <Agent at={5.2}>
        Both labs run both tests, and there’s a Quest center 1.8 miles from you with times on Tuesday.
      </Agent>
    </Chat>
  </Step>
)
